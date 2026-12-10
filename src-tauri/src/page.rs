//! The webview that shows the site. The site cannot call into the app: the app's UI polls a
//! script injected into every frame instead (`src/page`).

use std::sync::Mutex;
use std::sync::atomic::{AtomicU32, Ordering};
use std::time::Duration;

use serde::Serialize;
use serde_json::Value;
use tauri::utils::config::BackgroundThrottlingPolicy;
#[cfg(not(target_os = "linux"))]
use tauri::webview::WebviewBuilder;
use tauri::webview::{NewWindowFeatures, NewWindowResponse, PageLoadEvent, PermissionKind, PermissionResponse};
use tauri::{
    AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, Rect, State, Url, WebviewUrl, WebviewWindowBuilder,
};
use tokio::sync::oneshot;

use crate::window::MAIN;

pub const PAGE: &str = "page";
const SCRIPT: &str = include_str!(concat!(env!("CARGO_MANIFEST_DIR"), "/../out/page.js"));
const SYNC_TIMEOUT: Duration = Duration::from_secs(3);

/// WKWebView leaves the browser name out of its user agent, which many sites turn away.
#[cfg(target_os = "macos")]
const USER_AGENT: &str = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15";

pub struct Page {
    layout: Mutex<Layout>,
    /// Known only to the app and its injected script, so a site cannot pose as either.
    token: String,
}

/// Space the app's own UI keeps around the site, in logical pixels.
#[derive(Clone, Copy, Default)]
struct Layout {
    top: f64,
    right: f64,
}

impl Default for Page {
    fn default() -> Self {
        use std::hash::{BuildHasher, RandomState};
        let token = (0..2).map(|_| format!("{:016x}", RandomState::new().hash_one(0))).collect();
        Self { layout: Mutex::default(), token }
    }
}

#[derive(Clone, Serialize)]
struct Loading(bool);

pub fn is_web(url: &Url) -> bool {
    matches!(url.scheme(), "http" | "https")
}

fn may_visit(url: &Url) -> bool {
    is_web(url) || matches!(url.scheme(), "about" | "blob" | "data")
}

#[tauri::command]
pub async fn page_open(app: AppHandle, page: State<'_, Page>, url: Url) -> Result<(), String> {
    if !is_web(&url) {
        return Err("Only web pages can be opened.".into());
    }
    let opened = match app.get_webview(PAGE) {
        Some(view) => view.navigate(url),
        None => create(&app, &page, url),
    };
    opened.map_err(|error| error.to_string())
}

fn create(app: &AppHandle, page: &Page, url: Url) -> tauri::Result<()> {
    let script = SCRIPT.replace("__WCX_TOKEN__", &page.token);
    let popup_app = app.clone();

    // Linux stacks webviews in a column and ignores where they are put, so the site gets a window.
    #[cfg(target_os = "linux")]
    WebviewWindowBuilder::new(app, PAGE, WebviewUrl::External(url))
        .title("WebsiteRecX")
        .inner_size(1280.0, 760.0)
        .initialization_script_for_all_frames(script)
        .background_throttling(BackgroundThrottlingPolicy::Disabled)
        .on_navigation(may_visit)
        .on_new_window(move |url, features| open_popup(&popup_app, url, features))
        .on_page_load(|view, load| announce(view.app_handle(), load.event()))
        .on_permission_request(|_, kind| permission(kind))
        .build()?;

    #[cfg(not(target_os = "linux"))]
    {
        let Some(window) = app.get_window(MAIN) else { return Ok(()) };
        let builder = WebviewBuilder::new(PAGE, WebviewUrl::External(url))
            .initialization_script_for_all_frames(script)
            .background_throttling(BackgroundThrottlingPolicy::Disabled)
            .on_navigation(may_visit)
            .on_new_window(move |url, features| open_popup(&popup_app, url, features))
            .on_page_load(|view, load| announce(view.app_handle(), load.event()))
            .on_permission_request(|_, kind| permission(kind));
        #[cfg(target_os = "macos")]
        let builder = builder.user_agent(USER_AGENT);
        let bounds = bounds(app, &window)?;
        window.add_child(builder, bounds.0, bounds.1)?;
    }
    Ok(())
}

fn announce(app: &AppHandle, event: PageLoadEvent) {
    let _ = app.emit_to("ui", "page-loading", Loading(matches!(event, PageLoadEvent::Started)));
}

/// Any site can be opened here, so none of them may ask for the camera or microphone.
fn permission(kind: PermissionKind) -> PermissionResponse {
    match kind {
        PermissionKind::Microphone
        | PermissionKind::Camera
        | PermissionKind::Geolocation
        | PermissionKind::Notifications => PermissionResponse::Deny,
        _ => PermissionResponse::Default,
    }
}

/// Real popups keep `window.opener`, which "Sign in with…" flows need.
fn open_popup(app: &AppHandle, url: Url, features: NewWindowFeatures) -> NewWindowResponse<tauri::Wry> {
    static NEXT: AtomicU32 = AtomicU32::new(0);
    if !may_visit(&url) {
        return NewWindowResponse::Deny;
    }
    let label = format!("popup-{}", NEXT.fetch_add(1, Ordering::Relaxed));
    let popup_app = app.clone();
    let built = WebviewWindowBuilder::new(app, label, WebviewUrl::External(url))
        .title("WebsiteRecX")
        .inner_size(1000.0, 760.0)
        .window_features(features)
        .on_navigation(may_visit)
        .on_new_window(move |url, features| open_popup(&popup_app, url, features))
        .on_document_title_changed(|window, title| drop(window.set_title(&title)))
        .on_permission_request(|_, kind| permission(kind));
    #[cfg(target_os = "macos")]
    let built = built.user_agent(USER_AGENT);
    match built.build() {
        Ok(window) => NewWindowResponse::Create { window },
        Err(_) => NewWindowResponse::Deny,
    }
}

/// Closing it, rather than hiding it, stops the sound and gives the memory back.
#[tauri::command]
pub async fn page_close(app: AppHandle) {
    if let Some(view) = app.get_webview(PAGE) {
        let _ = view.close();
    }
}

#[tauri::command]
pub async fn page_go(app: AppHandle, action: String) {
    let Some(view) = app.get_webview(PAGE) else { return };
    let _ = match action.as_str() {
        "back" => view.eval("history.back()"),
        "forward" => view.eval("history.forward()"),
        "reload" => view.reload(),
        "focus" => view.set_focus(),
        _ => Ok(()),
    };
}

#[tauri::command]
pub async fn page_layout(app: AppHandle, page: State<'_, Page>, top: f64, right: f64) -> Result<(), ()> {
    *page.layout.lock().unwrap() = Layout { top, right };
    apply_layout(&app);
    Ok(())
}

pub fn apply_layout(app: &AppHandle) {
    let (Some(window), Some(view)) = (app.get_window(MAIN), app.get_webview(PAGE)) else { return };
    if view.window().label() != MAIN {
        return;
    }
    if let Ok((position, size)) = bounds(app, &window) {
        let _ = view.set_bounds(Rect { position: position.into(), size: size.into() });
    }
}

fn bounds(app: &AppHandle, window: &tauri::Window) -> tauri::Result<(LogicalPosition<f64>, LogicalSize<f64>)> {
    let Layout { top, right } = *app.state::<Page>().layout.lock().unwrap();
    let size = window.inner_size()?.to_logical::<f64>(window.scale_factor()?);
    Ok((LogicalPosition::new(0.0, top), LogicalSize::new((size.width - right).max(1.0), (size.height - top).max(1.0))))
}

/// Hands `commands` to the injected script and returns what the page is doing, or nothing while
/// it is still loading.
#[tauri::command]
pub async fn page_sync(app: AppHandle, page: State<'_, Page>, commands: Value) -> Result<Value, ()> {
    let Some(view) = app.get_webview(PAGE) else { return Ok(Value::Null) };
    let (send, receive) = oneshot::channel();
    let send = Mutex::new(Some(send));
    let script = format!("window.__wcx ? window.__wcx({:?}, {commands}) : null", page.token);
    let asked = view.eval_with_callback(script, move |result| {
        if let Some(send) = send.lock().unwrap().take() {
            let _ = send.send(result);
        }
    });
    if asked.is_err() {
        return Ok(Value::Null);
    }
    let answer = tokio::time::timeout(SYNC_TIMEOUT, receive).await.ok().and_then(Result::ok).unwrap_or_default();
    Ok(decode(&answer))
}

/// The script answers with JSON text, which the webview then encodes as JSON again.
fn decode(answer: &str) -> Value {
    serde_json::from_str::<String>(answer).ok().and_then(|text| serde_json::from_str(&text).ok()).unwrap_or(Value::Null)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sites_cannot_leave_the_web() {
        for (url, allowed) in [
            ("https://example.com", true),
            ("about:blank", true),
            ("file:///etc/passwd", false),
            ("tauri://localhost", false),
            ("javascript:alert(1)", false),
            ("nflx://open", false),
        ] {
            assert_eq!(may_visit(&Url::parse(url).unwrap()), allowed, "{url}");
        }
    }

    #[test]
    fn decodes_only_what_the_script_sends() {
        assert_eq!(decode(r#""{\"a\":1}""#), serde_json::json!({ "a": 1 }));
        for junk in ["null", "", "undefined", "3", r#""not json""#] {
            assert_eq!(decode(junk), Value::Null, "{junk}");
        }
    }

    #[test]
    fn each_launch_has_its_own_token() {
        let (a, b) = (Page::default(), Page::default());
        assert_eq!(a.token.len(), 32);
        assert_ne!(a.token, b.token);
    }
}
