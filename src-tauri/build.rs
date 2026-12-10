fn main() {
    // Listing the commands here means only webviews a capability names can call them,
    // so a website the app has open never can.
    let commands = tauri_build::AppManifest::new().commands(&[
        "start_url",
        "page_open",
        "page_close",
        "page_go",
        "page_layout",
        "page_sync",
        "sound_start",
        "sound_stop",
        "live_start",
        "live_tunnel",
        "live_stop",
    ]);
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(commands)).unwrap();
}
