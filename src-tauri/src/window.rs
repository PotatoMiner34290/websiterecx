use tauri::webview::{Color, WebviewBuilder};
use tauri::window::WindowBuilder;
use tauri::{App, AppHandle, LogicalPosition, Manager, WebviewUrl, WindowEvent};

pub const MAIN: &str = "main";
const UI: &str = "ui";
const BACKGROUND: Color = Color(0x12, 0x10, 0x0e, 0xff);

/// One window holding the app's own UI. The site is added on top of it later (see `page.rs`).
pub fn create(app: &App) -> tauri::Result<()> {
    let config = app.config().app.windows.iter().find(|window| window.label == MAIN);
    let window = WindowBuilder::from_config(app, config.expect("tauri.conf.json describes the window"))?.build()?;

    let ui = WebviewBuilder::new(UI, WebviewUrl::App("index.html".into()))
        .background_color(BACKGROUND)
        .background_throttling(tauri::utils::config::BackgroundThrottlingPolicy::Disabled)
        .disable_drag_drop_handler()
        .auto_resize();
    window.add_child(ui, LogicalPosition::new(0, 0), window.inner_size()?)?;

    let app = app.handle().clone();
    window.on_window_event(move |event| match event {
        WindowEvent::Resized(_) | WindowEvent::ScaleFactorChanged { .. } => crate::page::apply_layout(&app),
        // Sign-in popups must not keep the app running.
        WindowEvent::Destroyed => app.exit(0),
        _ => {}
    });
    Ok(())
}

pub fn focus(app: &AppHandle) {
    if let Some(window) = app.get_window(MAIN) {
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}
