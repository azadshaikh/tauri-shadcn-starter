#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod menus;
mod notifications;
mod preferences;
pub mod restart;
mod updates;
use menus::show_menu;
use preferences::{change, set_shortcut, Preferences};
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    sync::{
        atomic::{AtomicBool, AtomicUsize, Ordering},
        LazyLock, Mutex,
    },
};
use tauri::{
    AppHandle, Emitter, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent,
};
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_clipboard_manager::ClipboardExt;
use tauri_plugin_deep_link::DeepLinkExt;
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
use tauri_plugin_opener::OpenerExt;
use tauri_plugin_window_state::StateFlags;

fn config() -> &'static Value {
    static CONFIG: LazyLock<Value> = LazyLock::new(|| {
        serde_json::from_str(include_str!("../../app.config.json"))
            .expect("valid app configuration")
    });
    &CONFIG
}
fn feature(key: &str) -> bool {
    config()["features"][key] == true
}
fn packaged() -> bool {
    !cfg!(debug_assertions) && !tauri::is_dev()
}
fn scheme() -> &'static str {
    config()["scheme"].as_str().unwrap()
}
struct Desktop {
    prefs: Mutex<Preferences>,
    unavailable: AtomicBool,
    recording: Mutex<String>,
    progress: Mutex<updates::Progress>,
    zoom: Mutex<HashMap<String, f64>>,
}
fn changed(a: &AppHandle) {
    let _ = a.emit("changed", ());
}
fn active(a: &AppHandle) -> Option<WebviewWindow> {
    let windows = a.webview_windows();
    windows
        .values()
        .find(|w| w.is_focused().unwrap_or(false))
        .or_else(|| windows.values().next())
        .cloned()
}
fn show(a: &AppHandle, page: Option<&str>) {
    if let Some(w) = active(a) {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
        if let Some(page) = page {
            let _ = w.emit_to(w.label(), "navigate", page);
        }
    } else {
        let _ = open(a, page);
    }
}
fn destination(url: &tauri::Url) -> Option<&str> {
    if url.scheme() != scheme()
        || !matches!(url.path(), "" | "/")
        || url.query().is_some()
        || url.fragment().is_some()
        || !url.username().is_empty()
        || url.password().is_some()
        || url.port().is_some()
    {
        return None;
    }
    url.host_str().filter(|s| {
        matches!(
            *s,
            "overview" | "native" | "windows" | "settings" | "appearance" | "shortcuts" | "updates"
        )
    })
}
fn local_url(url: &tauri::Url) -> bool {
    let origin = url.as_str().split('#').next().unwrap();
    if !tauri::is_dev() {
        matches!(
            origin,
            "http://tauri.localhost/" | "tauri://localhost/" | "https://tauri.localhost/"
        )
    } else {
        origin == "http://127.0.0.1:1420/"
    }
}
fn open(a: &AppHandle, page: Option<&str>) -> tauri::Result<()> {
    static COUNTER: AtomicUsize = AtomicUsize::new(0);
    let index = COUNTER.fetch_add(1, Ordering::Relaxed);
    let b = WebviewWindowBuilder::new(
        a,
        format!("workspace-{index}"),
        WebviewUrl::App("index.html".into()),
    )
    .initialization_script(format!(
        "if(!location.hash) location.hash = {};",
        json!(page.unwrap_or(""))
    ))
    .title(&a.package_info().name)
    .inner_size(1120., 764.)
    .min_inner_size(820., 590.)
    .center()
    .visible(false)
    .on_navigation(local_url)
    .on_new_window(|_, _| tauri::webview::NewWindowResponse::Deny);
    #[cfg(target_os = "macos")]
    let b = b
        .title_bar_style(tauri::TitleBarStyle::Overlay)
        .hidden_title(true);
    #[cfg(not(target_os = "macos"))]
    let b = b.decorations(false);
    // Elevated Windows hosts ignore browser flags supplied via WebView2 environment
    // variables. Only the separate debug smoke application can opt into automation.
    #[cfg(all(windows, debug_assertions))]
    let b = match std::env::var_os("STARTER_SMOKE_PROFILE") {
        Some(profile)
            if a.config().identifier == format!("{}.smoke", config()["id"].as_str().unwrap()) =>
        {
            trace_startup("isolated smoke profile");
            b.data_directory(profile.into())
                .additional_browser_args("--remote-debugging-port=0 --disable-gpu --no-first-run")
        }
        _ => b,
    };
    trace_startup("creating WebView");
    let w = b.build()?;
    trace_startup("WebView created");
    w.show()?;
    w.set_focus()?;
    changed(a);
    Ok(())
}

#[derive(serde::Serialize)]
struct RuntimeInfo {
    name: String,
    version: String,
    platform: &'static str,
    arch: &'static str,
    tauri: &'static str,
    webview: String,
    rust: &'static str,
}

fn info(a: &AppHandle) -> RuntimeInfo {
    RuntimeInfo {
        name: a.package_info().name.clone(),
        version: a.package_info().version.to_string(),
        platform: match std::env::consts::OS {
            "windows" => "win32",
            "macos" => "darwin",
            other => other,
        },
        arch: match std::env::consts::ARCH {
            "x86_64" => "x64",
            "aarch64" => "arm64",
            other => other,
        },
        tauri: tauri::VERSION,
        webview: tauri::webview_version().unwrap_or_default(),
        rust: env!("RUST_VERSION"),
    }
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct Snapshot {
    #[serde(flatten)]
    runtime: RuntimeInfo,
    #[serde(flatten)]
    preferences: Preferences,
    scheme: &'static str,
    packaged: bool,
    windows: usize,
    maximized: bool,
    shortcut_unavailable: bool,
    tray: bool,
    launch: bool,
    can_launch: bool,
    os_managed_startup: bool,
    can_shortcut: bool,
    deep_links: bool,
    notifications: bool,
    protocol: bool,
    updates: bool,
    status: &'static str,
    notes: String,
}
#[tauri::command]
fn read(window: WebviewWindow, app: AppHandle, state: tauri::State<Desktop>) -> Snapshot {
    let preferences = state.prefs.lock().unwrap().clone();
    let can_launch = feature("launchAtLogin") && packaged();
    let protocol = feature("deepLinks")
        && app
            .deep_link()
            .is_registered(scheme())
            .unwrap_or(cfg!(target_os = "macos") && packaged());
    let (status, notes) = {
        let progress = state.progress.lock().unwrap();
        (progress.status, progress.notes.clone())
    };
    Snapshot {
        runtime: info(&app),
        preferences,
        scheme: scheme(),
        packaged: packaged(),
        windows: app.webview_windows().len(),
        maximized: window.is_maximized().unwrap_or(false),
        shortcut_unavailable: state.unavailable.load(Ordering::Relaxed),
        tray: app.tray_by_id("tray").is_some(),
        launch: can_launch && app.autolaunch().is_enabled().unwrap_or(false),
        can_launch,
        os_managed_startup: false,
        can_shortcut: feature("shortcut"),
        deep_links: feature("deepLinks"),
        notifications: feature("notifications"),
        protocol,
        updates: updates::enabled(),
        status,
        notes,
    }
}

#[tauri::command]
fn record_shortcut(window: WebviewWindow, state: tauri::State<Desktop>, active: bool) -> bool {
    let mut label = state.recording.lock().unwrap();
    if active {
        *label = window.label().into()
    } else if *label == window.label() {
        label.clear()
    }
    true
}
#[tauri::command]
async fn perform(app: AppHandle, window: WebviewWindow, action: String) -> Result<String, String> {
    let ok = match action.as_str() {
        "new" => open(&app, None).is_ok(),
        "minimize" => window.minimize().is_ok(),
        "maximize" => if window.is_maximized().unwrap_or(false) {
            window.unmaximize()
        } else {
            window.maximize()
        }
        .is_ok(),
        "close" => window.close().is_ok(),
        "quit" => {
            app.exit(0);
            true
        }
        "file" => {
            let selected = app.dialog().file().set_parent(&window).blocking_pick_file();
            if let Some(tauri_plugin_dialog::FilePath::Path(path)) = selected {
                if let Some(name) = path.file_name() {
                    return Ok(format!("file:{}", name.to_string_lossy()));
                }
            }
            true
        }
        "notify" if feature("notifications") => {
            let es = app.state::<Desktop>().prefs.lock().unwrap().language == "es";
            notifications::send(&app, es).is_ok()
        }
        "copy" => {
            let i = info(&app);
            app.clipboard()
                .write_text(format!(
                    "{} {}\n{} {}\nTauri {}\nWebView {}\nRust {}",
                    i.name, i.version, i.platform, i.arch, i.tauri, i.webview, i.rust
                ))
                .is_ok()
        }
        "link" if feature("deepLinks") => app
            .clipboard()
            .write_text(format!("{}://settings", scheme()))
            .is_ok(),
        "register" if cfg!(windows) && packaged() && feature("deepLinks") => {
            let registered = app.deep_link().register(scheme()).is_ok();
            changed(&app);
            registered
        }
        "github" | "releases" => {
            let suffix = if action == "releases" {
                "/releases"
            } else {
                ""
            };
            app.opener()
                .open_url(
                    format!(
                        "https://github.com/{}{suffix}",
                        config()["repository"].as_str().unwrap()
                    ),
                    None::<&str>,
                )
                .is_ok()
        }
        "updates" => updates::start(&app),
        "restart" => return Ok(updates::install(&app, &window).into()),
        _ => false,
    };
    Ok(if ok { "ok" } else { "unavailable" }.into())
}
fn trace_startup(stage: &str) {
    if cfg!(debug_assertions) && std::env::var_os("STARTER_TEST_TRACE").is_some() {
        eprintln!("Desktop test: {stage}");
    }
}
fn main() {
    trace_startup("starting");
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            show(app, None)
        }))
        .plugin(tauri_plugin_deep_link::init())
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(StateFlags::SIZE | StateFlags::POSITION | StateFlags::MAXIMIZED)
                .build(),
        )
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_autostart::Builder::new().build())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|a, _, event| {
                    if event.state() != ShortcutState::Pressed {
                        return;
                    }
                    let s = a.state::<Desktop>();
                    if let Some(w) = active(a) {
                        if w.is_focused().unwrap_or(false)
                            && *s.recording.lock().unwrap() == w.label()
                        {
                            let binding = s.prefs.lock().unwrap().bindings["global"].clone();
                            let _ = w.emit_to(w.label(), "captured", binding);
                            return;
                        }
                    }
                    show(a, None)
                })
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            read,
            change,
            set_shortcut,
            record_shortcut,
            perform,
            show_menu
        ])
        .on_menu_event(|a, e| menus::handle(a, e.id().as_ref()))
        .on_window_event(|w, event| {
            let a = w.app_handle();
            let s = a.state::<Desktop>();
            match event {
                WindowEvent::CloseRequested { api, .. }
                    if a.webview_windows().len() == 1
                        && s.prefs.lock().unwrap().background
                        && a.tray_by_id("tray").is_some() =>
                {
                    api.prevent_close();
                    let _ = w.hide();
                }
                WindowEvent::Destroyed => {
                    s.zoom.lock().unwrap().remove(w.label());
                    changed(a);
                }
                WindowEvent::Focused(false) => {
                    let mut label = s.recording.lock().unwrap();
                    if *label == w.label() {
                        label.clear()
                    }
                }
                WindowEvent::Resized(_) => {
                    let _ = w.emit_to(w.label(), "changed", ());
                }
                _ => (),
            }
        })
        .setup(|app| {
            trace_startup("initializing plugins");
            if updates::enabled() {
                app.handle()
                    .plugin(tauri_plugin_updater::Builder::new().build())?;
            }
            let a = app.handle();
            let mut prefs = preferences::load(a);
            let unavailable = prefs.shortcut
                && a.global_shortcut()
                    .register(prefs.bindings["global"].as_str())
                    .is_err();
            if unavailable {
                prefs.shortcut = false;
            }
            a.manage(Desktop {
                prefs: Mutex::new(prefs),
                unavailable: AtomicBool::new(unavailable),
                recording: Mutex::default(),
                zoom: Mutex::default(),
                progress: Mutex::new(updates::Progress {
                    status: "idle",
                    ..Default::default()
                }),
            });
            trace_startup("initializing tray");
            if feature("tray") && menus::tray(a).is_err() {
                eprintln!("Tray unavailable");
            }
            #[cfg(target_os = "macos")]
            {
                let es = a.state::<Desktop>().prefs.lock().unwrap().language == "es";
                menus::mac_menu(a, es)?;
            }
            let urls = a
                .deep_link()
                .get_current()
                .ok()
                .flatten()
                .unwrap_or_default();
            let page = urls
                .first()
                .and_then(destination)
                .filter(|_| feature("deepLinks"));
            open(a, page)?;
            let handle = a.clone();
            a.deep_link().on_open_url(move |event| {
                if feature("deepLinks") {
                    if let Some(page) = event.urls().first().and_then(destination) {
                        show(&handle, Some(page))
                    }
                }
            });
            updates::schedule(a.clone());
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("desktop runtime");
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn safe_links() {
        let link = |path: &str| tauri::Url::parse(&format!("{}://{path}", scheme())).unwrap();
        assert_eq!(destination(&link("settings")), Some("settings"));
        for path in [
            "quit",
            "new",
            "settings?run=x",
            "settings/path",
            "x@settings",
            "settings#quit",
        ] {
            assert!(destination(&link(path)).is_none())
        }
    }
    #[test]
    fn navigation_is_local() {
        for url in [
            "https://example.com/",
            "http://localhost:1420/",
            "http://127.0.0.1:1420/other",
        ] {
            assert!(!local_url(&tauri::Url::parse(url).unwrap()))
        }
    }
}
