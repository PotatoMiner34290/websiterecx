use std::sync::Mutex;

use serde::Serialize;
use tauri::State;

use crate::server::Server;
use crate::tunnel::Tunnel;

/// The open room, if there is one. Dropping the parts shuts them down.
#[derive(Default)]
pub struct Live(Mutex<Room>);

#[derive(Default)]
struct Room {
    server: Option<Server>,
    tunnel: Option<Tunnel>,
    /// Goes up whenever the room stops, so slow work can tell its room is gone.
    generation: u64,
}

impl Live {
    pub fn stop(&self) {
        let mut room = self.0.lock().unwrap();
        *room = Room { generation: room.generation + 1, ..Room::default() };
    }
}

#[derive(Serialize)]
pub struct Address {
    ip: String,
    iface: String,
    url: String,
}

#[tauri::command]
pub async fn live_start(live: State<'_, Live>, code: String) -> Result<Vec<Address>, String> {
    live.stop();
    let generation = live.0.lock().unwrap().generation;
    let server = Server::start(&code).await.map_err(|error| error.to_string())?;
    let port = server.port();
    let mut room = live.0.lock().unwrap();
    if room.generation != generation {
        return Err("The room was closed.".into());
    }
    room.server = Some(server);

    let mut found = lan_addresses();
    if found.is_empty() {
        found.push(("127.0.0.1".into(), "this computer".into()));
    }
    Ok(found
        .into_iter()
        .map(|(ip, iface)| Address { url: format!("http://{ip}:{port}/w/{code}"), ip, iface })
        .collect())
}

#[tauri::command]
pub async fn live_tunnel(app: tauri::AppHandle, live: State<'_, Live>) -> Result<String, String> {
    let (port, generation) = {
        let room = live.0.lock().unwrap();
        let server = room.server.as_ref().ok_or("Start the room first.")?;
        (server.port(), room.generation)
    };
    let tunnel = Tunnel::open(&app, port).await?;
    let url = tunnel.url().to_owned();
    let mut room = live.0.lock().unwrap();
    if room.generation != generation {
        return Err("The room was closed.".into());
    }
    room.tunnel = Some(tunnel);
    Ok(url)
}

#[tauri::command]
pub async fn live_stop(live: State<'_, Live>) -> Result<(), ()> {
    live.stop();
    Ok(())
}

fn lan_addresses() -> Vec<(String, String)> {
    let found = if_addrs::get_if_addrs().unwrap_or_default().into_iter().filter_map(|iface| match iface.ip() {
        std::net::IpAddr::V4(ip) if !ip.is_loopback() && !ip.is_link_local() => Some((ip.to_string(), iface.name)),
        _ => None,
    });
    ranked(found.collect())
}

/// Most likely to work for a friend first: real links before VPNs and virtual machines.
fn ranked(mut found: Vec<(String, String)>) -> Vec<(String, String)> {
    const VIRTUAL: [&str; 11] =
        ["utun", "tun", "tap", "wg", "tailscale", "docker", "br-", "veth", "vmnet", "bridge", "vethernet"];
    found.sort_by_key(|(ip, iface)| {
        let iface = iface.to_lowercase();
        let starts = |names: &[&str]| names.iter().any(|name| iface.starts_with(name));
        if starts(&VIRTUAL) {
            4
        } else if iface == "en0" || starts(&["wi-fi", "wifi", "wl"]) {
            0
        } else if starts(&["en", "eth"]) {
            1
        } else if ip.starts_with("192.168.") || ip.starts_with("10.") {
            2
        } else {
            3
        }
    });
    found
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn real_links_come_before_vpns_and_virtual_machines() {
        let found = [
            ("100.64.0.2", "utun4"),
            ("172.20.0.1", "vEthernet (WSL)"),
            ("10.0.0.4", "Ethernet"),
            ("192.168.1.5", "Wi-Fi"),
        ];
        let sorted = ranked(found.map(|(ip, iface)| (ip.into(), iface.into())).to_vec());
        let ips: Vec<_> = sorted.iter().map(|(ip, _)| ip.as_str()).collect();
        assert_eq!(ips, ["192.168.1.5", "10.0.0.4", "100.64.0.2", "172.20.0.1"]);
    }
}
