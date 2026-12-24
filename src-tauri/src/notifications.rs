use tauri::AppHandle;

type Result = std::result::Result<(), Box<dyn std::error::Error + Send + Sync>>;

// Register only on explicit notification requests. The plugin otherwise falls
// back to the PowerShell sender for executables in Cargo's output directories.
#[cfg(windows)]
pub fn send(app: &AppHandle, spanish: bool) -> Result {
    use std::fs;
    use tauri::Manager;
    use tauri_winrt_notification::{IconCrop, Toast};
    use windows_registry::CURRENT_USER;

    let id = &app.config().identifier;
    let name = &app.package_info().name;
    let dir = app.path().app_local_data_dir()?;
    fs::create_dir_all(&dir)?;
    let icon = dir.join("notification.png");
    let bytes = include_bytes!("../../assets/generated/icon.png");
    if fs::read(&icon).ok().as_deref() != Some(bytes.as_slice()) {
        fs::write(&icon, bytes)?;
    }

    let sender = CURRENT_USER.create(format!(r"Software\Classes\AppUserModelId\{id}"))?;
    sender.set_string("DisplayName", name)?;
    sender.set_string("IconBackgroundColor", "0")?;
    sender.set_hstring("IconUri", &icon.as_path().into())?;

    let handle = app.clone();
    Toast::new(id)
        .title(name)
        .text1(if spanish {
            "Haz clic para volver a tu ventana."
        } else {
            "Click to return to your workspace."
        })
        .icon(&icon, IconCrop::Square, name)
        .on_activated(move |_| {
            let target = handle.clone();
            let _ = handle.run_on_main_thread(move || super::show(&target, Some("native")));
            Ok(())
        })
        .show()?;
    Ok(())
}

#[cfg(not(windows))]
pub fn send(app: &AppHandle, spanish: bool) -> Result {
    use tauri_plugin_notification::NotificationExt;
    app.notification()
        .builder()
        .title(&app.package_info().name)
        .body(if spanish {
            "Las notificaciones funcionan."
        } else {
            "Desktop notifications are working."
        })
        .show()?;
    Ok(())
}
