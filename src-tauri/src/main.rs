#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod cloudflared;
mod live;
mod page;
mod server;
#[cfg(target_os = "macos")]
mod sound;
#[cfg(not(target_os = "macos"))]
#[path = "sound_stub.rs"]
mod sound;
mod tunnel;
mod window;

use tauri::{Manager, RunEvent, Url};

/// A link passed on the command line.
#[tauri::command]
fn start_url() -> Option<String> {
    std::env::args().skip(1).find(|arg| Url::parse(arg).is_ok_and(|url| page::is_web(&url)))
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| window::focus(app)))
        .plugin(tauri_plugin_opener::init())
        .manage(page::Page::default())
        .manage(live::Live::default())
        .manage(sound::Sound::default())
        .invoke_handler(tauri::generate_handler![
            start_url,
            page::page_open,
            page::page_close,
            page::page_go,
            page::page_layout,
            page::page_sync,
            sound::sound_start,
            sound::sound_stop,
            live::live_start,
            live::live_tunnel,
            live::live_stop,
        ])
        .setup(|app| Ok(window::create(app)?))
        .build(tauri::generate_context!())
        .expect("the app could not start")
        .run(|app, event| {
            if let RunEvent::Exit = event {
                app.state::<live::Live>().stop();
            }
        });
}
