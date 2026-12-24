use super::*;
use tauri::menu::{Menu, MenuBuilder, Submenu, SubmenuBuilder};
fn section(a: &AppHandle, key: &str, es: bool) -> tauri::Result<Submenu<tauri::Wry>> {
    let t = |en: &'static str, sp: &'static str| if es { sp } else { en };
    let p = a.state::<Desktop>().prefs.lock().unwrap().clone();
    let label = |text: &str, k: &str| {
        format!(
            "{}    {}",
            text,
            p.bindings[k].replace(
                "CommandOrControl",
                if cfg!(target_os = "macos") {
                    "⌘"
                } else {
                    "Ctrl"
                }
            )
        )
    };
    let menu = match key {
        "file" => SubmenuBuilder::new(a, t("File", "Archivo"))
            .text("new", label(t("New Window", "Nueva ventana"), "newWindow"))
            .text("settings", label(t("Settings", "Ajustes"), "settings"))
            .separator()
            .text("close", t("Close", "Cerrar"))
            .text("exit", t("Quit", "Salir")),
        "edit" => SubmenuBuilder::new(a, t("Edit", "Editar"))
            .undo()
            .redo()
            .separator()
            .cut()
            .copy()
            .paste()
            .select_all(),
        "view" => SubmenuBuilder::new(a, t("View", "Ver"))
            .text("search", label(t("Search…", "Buscar…"), "search"))
            .separator()
            .text("overview", label(t("Overview", "Resumen"), "overview"))
            .text("appearance", t("Appearance", "Apariencia"))
            .separator()
            .text("reload", t("Reload", "Recargar"))
            .text("reset", "100%")
            .text("zoomIn", t("Zoom in", "Acercar"))
            .text("zoomOut", t("Zoom out", "Alejar"))
            .text("full", t("Full screen", "Pantalla completa"))
            .minimize(),
        _ => SubmenuBuilder::new(a, t("Help", "Ayuda"))
            .text("updates", t("Updates", "Actualizaciones"))
            .about(None),
    };
    menu.build()
}
#[tauri::command]
pub fn show_menu(
    window: WebviewWindow,
    section: String,
    left: f64,
    top: f64,
    spanish: bool,
) -> bool {
    if !matches!(section.as_str(), "file" | "edit" | "view" | "help")
        || !(0.0..=10000.).contains(&left)
        || !(0.0..=10000.).contains(&top)
    {
        return false;
    }
    let Ok(m) = self::section(window.app_handle(), &section, spanish) else {
        return false;
    };
    window
        .popup_menu_at(&m, tauri::LogicalPosition::new(left, top))
        .is_ok()
}
#[cfg(target_os = "macos")]
pub fn mac_menu(a: &AppHandle, es: bool) -> tauri::Result<()> {
    let mut b = MenuBuilder::new(a).item(
        &SubmenuBuilder::new(a, &a.package_info().name)
            .about(None)
            .separator()
            .hide()
            .quit()
            .build()?,
    );
    for k in ["file", "edit", "view", "help"] {
        b = b.item(&section(a, k, es)?);
    }
    a.set_menu(b.build()?)?;
    Ok(())
}
pub fn tray(a: &AppHandle) -> tauri::Result<()> {
    use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
    let es = a.state::<Desktop>().prefs.lock().unwrap().language == "es";
    let menu: Menu<_> = MenuBuilder::new(a)
        .text("show", if es { "Mostrar" } else { "Show" })
        .text("new", if es { "Nueva ventana" } else { "New Window" })
        .separator()
        .text("exit", if es { "Salir" } else { "Quit" })
        .build()?;
    if let Some(tray) = a.tray_by_id("tray") {
        return tray.set_menu(Some(menu));
    }
    TrayIconBuilder::with_id("tray")
        .icon(a.default_window_icon().unwrap().clone())
        .tooltip(&a.package_info().name)
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_tray_icon_event(|tray, event| {
            if matches!(
                event,
                TrayIconEvent::Click {
                    button: MouseButton::Left,
                    button_state: MouseButtonState::Up,
                    ..
                }
            ) {
                show(tray.app_handle(), None)
            }
        })
        .build(a)?;
    Ok(())
}
pub fn handle(a: &AppHandle, id: &str) {
    match id {
        "exit" => a.exit(0),
        "show" => show(a, None),
        "new" => {
            let _ = open(a, None);
        }
        _ => {
            if let Some(w) = active(a) {
                match id {
                    "close" => {
                        let _ = w.close();
                    }
                    "reload" => {
                        let _ = w.reload();
                    }
                    "full" => {
                        let _ = w.set_fullscreen(!w.is_fullscreen().unwrap_or(false));
                    }
                    "zoomIn" | "zoomOut" | "reset" => {
                        let s = a.state::<Desktop>();
                        let mut zoom = s.zoom.lock().unwrap();
                        let level = zoom.entry(w.label().into()).or_insert(1.);
                        *level = match id {
                            "zoomIn" => *level + 0.1,
                            "zoomOut" => *level - 0.1,
                            _ => 1.0,
                        }
                        .clamp(0.5, 3.);
                        let _ = w.set_zoom(*level);
                    }
                    "search" | "settings" | "overview" | "appearance" | "updates" => {
                        let _ = w.emit_to(w.label(), "navigate", id);
                    }
                    _ => (),
                }
            }
        }
    }
}
