use super::*;
use tauri_plugin_updater::{Update, UpdaterExt};
#[derive(Default)]
pub struct Progress {
    pub status: &'static str,
    pub notes: String,
    pub pending: Option<(Update, Vec<u8>)>,
}
pub fn enabled() -> bool {
    packaged()
        && feature("updates")
        && (!cfg!(target_os = "linux") || std::env::var_os("APPIMAGE").is_some())
        && config()["updateBase"]
            .as_str()
            .is_some_and(|s| s.starts_with("https://"))
        && config()["updatePublicKey"]
            .as_str()
            .is_some_and(|s| !s.is_empty())
}
pub fn can_change(a: &AppHandle) -> bool {
    enabled()
        && matches!(
            a.state::<Desktop>().progress.lock().unwrap().status,
            "idle" | "error" | "current"
        )
}
fn set(a: &AppHandle, status: &'static str, pending: Option<(Update, Vec<u8>)>) {
    let s = a.state::<Desktop>();
    let mut p = s.progress.lock().unwrap();
    p.notes = pending
        .as_ref()
        .and_then(|(u, _)| u.body.clone())
        .unwrap_or_default();
    p.status = status;
    p.pending = pending;
    drop(p);
    changed(a);
}
async fn check(
    a: &AppHandle,
    channel: String,
) -> Result<(), Box<dyn std::error::Error + Send + Sync>> {
    let base = config()["updateBase"]
        .as_str()
        .unwrap()
        .trim_end_matches('/');
    let url = tauri::Url::parse(&format!("{base}/{channel}/latest.json"))?;
    let updater = a
        .updater_builder()
        .pubkey(config()["updatePublicKey"].as_str().unwrap())
        .endpoints(vec![url])?
        .build()?;
    if let Some(update) = updater.check().await? {
        set(a, "downloading", None);
        let bytes = update.download(|_, _| {}, || {}).await?;
        set(a, "ready", Some((update, bytes)));
    } else {
        set(a, "current", None);
    }
    Ok(())
}
pub fn start(a: &AppHandle) -> bool {
    if !enabled() {
        return false;
    }
    let s = a.state::<Desktop>();
    let prefs = s.prefs.lock().unwrap();
    let mut p = s.progress.lock().unwrap();
    if !matches!(p.status, "idle" | "error" | "current") {
        return false;
    }
    let channel = prefs.channel.clone();
    p.status = "checking";
    drop(p);
    drop(prefs);
    changed(a);
    let a = a.clone();
    tauri::async_runtime::spawn(async move {
        if check(&a, channel).await.is_err() {
            set(&a, "error", None)
        }
    });
    true
}
pub fn install(a: &AppHandle, window: &WebviewWindow) -> &'static str {
    use tauri_plugin_dialog::MessageDialogButtons;
    let state = a.state::<Desktop>();
    let Some((update, bytes)) = state.progress.lock().unwrap().pending.take() else {
        return "unavailable";
    };
    set(a, "preparing", None);
    if let Some(guard) = a.try_state::<restart::RestartGuard>() {
        let result = guard.prepare(|| {
            let es = state.prefs.lock().unwrap().language == "es";
            let (message, save, cancel) = if es {
                (
                    "¿Guardar los cambios antes de reiniciar para actualizar?",
                    "Guardar y reiniciar",
                    "Cancelar",
                )
            } else {
                (
                    "Save changes before restarting to update?",
                    "Save and restart",
                    "Cancel",
                )
            };
            a.dialog()
                .message(message)
                .parent(window)
                .buttons(MessageDialogButtons::OkCancelCustom(
                    save.into(),
                    cancel.into(),
                ))
                .blocking_show()
        });
        if !matches!(result, Ok(true)) {
            set(a, "ready", Some((update, bytes)));
            return if result.is_err() {
                "unavailable"
            } else {
                "cancelled"
            };
        }
    }
    if update.install(bytes).is_ok() {
        a.restart()
    }
    set(a, "error", None);
    "unavailable"
}
pub fn schedule(a: AppHandle) {
    if !enabled() {
        return;
    }
    std::thread::spawn(move || loop {
        let automatic = a.state::<Desktop>().prefs.lock().unwrap().automatic;
        if automatic {
            start(&a);
        }
        std::thread::sleep(std::time::Duration::from_secs(4 * 3600));
    });
}
