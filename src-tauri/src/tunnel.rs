//! A public address for the room, through a Cloudflare quick tunnel.

use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::time::Duration;

use serde_json::Value;
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Manager};
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::{Child, Command};
use tokio::time::{Instant, sleep, timeout};

use crate::cloudflared::{self, VERSION};

const DOWNLOAD_TIMEOUT: Duration = Duration::from_secs(180);
const START_TIMEOUT: Duration = Duration::from_secs(60);
const DNS_TIMEOUT: Duration = Duration::from_secs(20);

pub struct Tunnel {
    url: String,
    process: Child,
}

impl Tunnel {
    pub async fn open(app: &AppHandle, port: u16) -> Result<Self, String> {
        let data = app.path().app_data_dir().map_err(text)?;
        let binary = ensure_binary(&data.join("bin").join(VERSION)).await?;

        // QUIC is blocked on plenty of networks (schools, hotspots). HTTP/2 works everywhere.
        let mut command = Command::new(binary);
        command
            .args(["tunnel", "--url", &format!("http://127.0.0.1:{port}"), "--no-autoupdate", "--protocol", "http2"])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::piped())
            .kill_on_drop(true);
        hide_console(&mut command);
        let mut process = command.spawn().map_err(text)?;

        let mut lines = BufReader::new(process.stderr.take().ok_or("The tunnel helper has no log.")?).lines();
        let url = timeout(START_TIMEOUT, async {
            let (mut url, mut connected) = (None, false);
            while let Ok(Some(line)) = lines.next_line().await {
                url = url.or_else(|| cloudflared::find_url(&line));
                // The address is announced well before anything can reach it.
                connected |= cloudflared::is_connected(&line);
                if let (Some(url), true) = (&url, connected) {
                    return Ok(url.clone());
                }
            }
            Err("The tunnel stopped. Try again.")
        })
        .await
        .map_err(|_| "Your network seems to be blocking the tunnel. Try another one, such as a hotspot.")??;

        // Keep reading, or the helper stalls once its log fills the pipe.
        tauri::async_runtime::spawn(async move { while let Ok(Some(_)) = lines.next_line().await {} });
        wait_for_hostname(url.trim_start_matches("https://")).await;
        Ok(Self { url, process })
    }

    pub fn url(&self) -> &str {
        &self.url
    }
}

impl Drop for Tunnel {
    fn drop(&mut self) {
        // Asked directly: on quit the runtime may be gone before it gets to `kill_on_drop`.
        let _ = self.process.start_kill();
    }
}

/// A new hostname takes a few seconds to exist. Asking over HTTPS avoids the system resolver,
/// which would remember the "no such host" answer and keep the link broken for this computer.
async fn wait_for_hostname(hostname: &str) {
    let client = reqwest::Client::new();
    let query = format!("https://cloudflare-dns.com/dns-query?type=A&name={hostname}");
    let deadline = Instant::now() + DNS_TIMEOUT;
    while Instant::now() < deadline {
        let request = client.get(&query).header("accept", "application/dns-json").timeout(Duration::from_secs(5));
        if let Ok(response) = request.send().await
            && let Ok(body) = response.json::<Value>().await
            && body["Answer"].as_array().is_some_and(|answers| !answers.is_empty())
        {
            return;
        }
        sleep(Duration::from_secs(1)).await;
    }
}

async fn ensure_binary(dir: &Path) -> Result<PathBuf, String> {
    let asset = cloudflared::asset(std::env::consts::OS, std::env::consts::ARCH)
        .ok_or("Internet links are not available on this kind of computer.")?;
    let name = if cfg!(windows) { "cloudflared.exe" } else { "cloudflared" };
    let binary = dir.join(name);
    if binary.exists() {
        return Ok(binary);
    }

    let url = format!("https://github.com/cloudflare/cloudflared/releases/download/{VERSION}/{}", asset.name);
    let download = async { reqwest::get(url).await?.error_for_status()?.bytes().await };
    let data = timeout(DOWNLOAD_TIMEOUT, download)
        .await
        .map_err(|_| "Downloading the tunnel helper took too long.")?
        .map_err(|error| format!("Could not download the tunnel helper. {error}"))?;
    let digest: String = Sha256::digest(&data).iter().map(|byte| format!("{byte:02x}")).collect();
    if digest != asset.sha256 {
        return Err("The tunnel helper download was damaged. Try again.".into());
    }

    // Unpack next to the target and rename last, so a crash never leaves a half-written binary.
    let staging = dir.with_extension("partial");
    std::fs::create_dir_all(&staging).map_err(text)?;
    let staged = staging.join(name);
    if asset.name.ends_with(".tgz") {
        let archive = staging.join(asset.name);
        std::fs::write(&archive, &data).map_err(text)?;
        let unpacked =
            Command::new("tar").arg("-xzf").arg(&archive).arg("-C").arg(&staging).status().await.map_err(text)?;
        if !unpacked.success() {
            return Err("Could not unpack the tunnel helper.".into());
        }
        let _ = std::fs::remove_file(archive);
    } else {
        std::fs::write(&staged, &data).map_err(text)?;
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&staged, std::fs::Permissions::from_mode(0o755)).map_err(text)?;
    }
    std::fs::rename(&staging, dir).map_err(text)?;
    Ok(binary)
}

fn hide_console(command: &mut Command) {
    #[cfg(windows)]
    command.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    #[cfg(not(windows))]
    let _ = command;
}

fn text(error: impl std::fmt::Display) -> String {
    error.to_string()
}
