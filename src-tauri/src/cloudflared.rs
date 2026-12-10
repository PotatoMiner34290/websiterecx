//! Which tunnel helper to run, and how to read its log.

/// Pinned so the app only ever runs the exact binaries listed here.
pub const VERSION: &str = "2026.12.0";

pub struct Asset {
    pub name: &'static str,
    pub sha256: &'static str,
}

/// Takes the names in `std::env::consts`.
pub fn asset(os: &str, arch: &str) -> Option<Asset> {
    let (name, sha256) = match (os, arch) {
        ("macos", "aarch64") => {
            ("cloudflared-darwin-arm64.tgz", "898c3fbb9660b56c1badc03e9cb978e9c503c206dc9ce611126da681de726d60")
        }
        ("macos", "x86_64") => {
            ("cloudflared-darwin-amd64.tgz", "09d1bf18ac1659e14d008e4111be2e312b0227173ace39f96219c8e1fa3bf5a7")
        }
        ("linux", "aarch64") => {
            ("cloudflared-linux-arm64", "113022beb797eb4bb1fa4a32f451aac7ea013dbfad1a55ee22b59c424bf2d373")
        }
        ("linux", "x86_64") => {
            ("cloudflared-linux-amd64", "55a73f40dfac9bee4a3bde83d8e8ff9364ba35816c4921adca949dc4fb9ba3ef")
        }
        // Windows on ARM runs the x64 build under emulation.
        ("windows", _) => {
            ("cloudflared-windows-amd64.exe", "d0e5ea55d46d0d28e5b55029f5a960b08751594634eb75e43652aeeb0082bcba")
        }
        _ => return None,
    };
    Some(Asset { name, sha256 })
}

pub fn is_connected(line: &str) -> bool {
    line.contains("Registered tunnel connection")
}

/// cloudflared logs its own API host when it fails, which is not a tunnel address.
pub fn find_url(line: &str) -> Option<String> {
    let (_, rest) = line.split_once("https://")?;
    let (name, _) = rest.split_once(".trycloudflare.com")?;
    let valid = !name.is_empty() && name != "api" && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '-');
    valid.then(|| format!("https://{name}.trycloudflare.com"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn picks_the_build_for_this_computer() {
        for (os, arch, name) in [
            ("macos", "aarch64", "cloudflared-darwin-arm64.tgz"),
            ("linux", "x86_64", "cloudflared-linux-amd64"),
            ("windows", "aarch64", "cloudflared-windows-amd64.exe"),
        ] {
            assert_eq!(asset(os, arch).unwrap().name, name);
        }
        assert!(asset("freebsd", "x86_64").is_none());
    }

    #[test]
    fn does_not_mistake_the_api_for_a_tunnel() {
        assert_eq!(find_url(r#"Post "https://api.trycloudflare.com/tunnel": timeout"#), None);
        assert_eq!(
            find_url("|  https://gel-mem-magical.trycloudflare.com  |").as_deref(),
            Some("https://gel-mem-magical.trycloudflare.com")
        );
    }

    #[test]
    fn is_only_ready_once_connected() {
        assert!(!is_connected("Your quick Tunnel has been created!"));
        assert!(is_connected("INF Registered tunnel connection connIndex=0"));
    }
}
