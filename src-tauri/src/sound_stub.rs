//! Only macOS needs help capturing sound (see `sound.rs`). Elsewhere the page does it itself.

use tauri::ipc::{Channel, InvokeResponseBody};

#[derive(Default)]
pub struct Sound {}

#[tauri::command]
pub fn sound_start(channel: Channel<InvokeResponseBody>) {
    let _ = channel;
}

#[tauri::command]
pub fn sound_stop() {}
