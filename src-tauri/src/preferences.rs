use super::*;
use serde::{Deserialize, Serialize};
use std::{collections::BTreeMap, fs, path::PathBuf};
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_global_shortcut::GlobalShortcutExt;

#[derive(Clone, Serialize, Deserialize, Debug, PartialEq)]
#[serde(default)]
pub struct Preferences {
    pub theme: String,
    pub language: String,
    pub channel: String,
    pub shortcut: bool,
    pub background: bool,
    pub automatic: bool,
    pub bindings: BTreeMap<String, String>,
}
impl Default for Preferences {
    fn default() -> Self {
        Self {
            theme: "system".into(),
            language: "system".into(),
            channel: "stable".into(),
            shortcut: false,
            background: false,
            automatic: false,
            bindings: [
                ("search", "K"),
                ("sidebar", "B"),
                ("newWindow", "N"),
                ("settings", ","),
                ("overview", "1"),
                ("global", "Shift+Space"),
            ]
            .into_iter()
            .map(|(k, v)| (k.into(), format!("CommandOrControl+{v}")))
            .collect(),
        }
    }
}
fn path(a: &AppHandle) -> Option<PathBuf> {
    Some(a.path().app_config_dir().ok()?.join("preferences.json"))
}
pub fn load(a: &AppHandle) -> Preferences {
    let mut p: Preferences = path(a)
        .and_then(|f| fs::read(f).ok())
        .and_then(|b| serde_json::from_slice(&b).ok())
        .unwrap_or_default();
    let default = Preferences::default();
    if p.bindings.keys().ne(default.bindings.keys())
        || p.bindings.iter().any(|(k, v)| issue(&p, k, v).is_some())
    {
        p.bindings = default.bindings;
    }
    if !matches!(p.theme.as_str(), "system" | "light" | "dark") {
        p.theme = default.theme
    }
    if !matches!(p.language.as_str(), "system" | "en" | "es") {
        p.language = default.language
    }
    if !matches!(p.channel.as_str(), "stable" | "beta") {
        p.channel = default.channel
    }
    p.shortcut &= feature("shortcut");
    p.background &= feature("tray");
    p.automatic &= updates::enabled();
    p
}
fn persist(a: &AppHandle, p: &Preferences) -> std::io::Result<()> {
    let file = path(a).ok_or_else(|| std::io::Error::other("No profile"))?;
    fs::create_dir_all(file.parent().unwrap())?;
    let tmp = file.with_extension("tmp");
    fs::write(&tmp, serde_json::to_vec(p)?)?;
    fs::rename(tmp, file)
}
fn issue<'a>(p: &'a Preferences, key: &str, value: &str) -> Option<&'a str> {
    let rest = if let Some(s) = value.strip_prefix("CommandOrControl+") {
        if matches!(
            s,
            "A" | "C"
                | "V"
                | "X"
                | "Z"
                | "Y"
                | "Q"
                | "W"
                | "M"
                | "R"
                | "H"
                | "0"
                | "="
                | "-"
                | "Space"
                | "Shift+Z"
                | "Shift+V"
                | "Shift+W"
                | "Shift+R"
                | "Shift+I"
                | "Shift+J"
                | "Shift+C"
                | "Shift+="
                | "Shift+-"
                | "Alt+I"
                | "Alt+H"
                | "Alt+M"
                | "Alt+F"
        ) {
            return Some("reserved");
        }
        s.strip_prefix("Alt+").unwrap_or(s)
    } else if let Some(s) = value.strip_prefix("Alt+") {
        if matches!(s, "F4" | "Space" | "Shift+F4") {
            return Some("reserved");
        }
        s
    } else {
        return Some("invalid");
    };
    let k = rest.strip_prefix("Shift+").unwrap_or(rest);
    if !(k == "Space"
        || (k.len() == 1 && "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789,./;='-".contains(k))
        || (1..=12).any(|i| k == format!("F{i}")))
    {
        return Some("invalid");
    }
    p.bindings
        .iter()
        .find(|(n, v)| n.as_str() != key && v.as_str() == value)
        .map(|(n, _)| n.as_str())
}
fn commit(a: &AppHandle, p: &mut Preferences, next: Preferences) -> &'static str {
    let old = p.bindings["global"].as_str();
    let new = next.bindings["global"].as_str();
    let register = next.shortcut && (!p.shortcut || old != new);
    if register && a.global_shortcut().register(new).is_err() {
        return "unavailable";
    }
    if persist(a, &next).is_err() {
        if register {
            let _ = a.global_shortcut().unregister(new);
        }
        return "save-failed";
    }
    if p.shortcut && (!next.shortcut || old != new) {
        let _ = a.global_shortcut().unregister(old);
    }
    let refresh_menus = p.language != next.language || p.bindings != next.bindings;
    *p = next;
    if refresh_menus {
        let handle = a.clone();
        // Native menu builders read the committed preferences after this lock is released.
        tauri::async_runtime::spawn_blocking(move || {
            if handle.tray_by_id("tray").is_some() {
                let _ = menus::tray(&handle);
            }
            #[cfg(target_os = "macos")]
            {
                let es = handle.state::<Desktop>().prefs.lock().unwrap().language == "es";
                let _ = menus::mac_menu(&handle, es);
            }
        });
    }
    a.state::<Desktop>()
        .unavailable
        .store(false, Ordering::Relaxed);
    changed(a);
    "ok"
}
#[tauri::command]
pub fn set_shortcut(
    app: AppHandle,
    state: tauri::State<Desktop>,
    name: String,
    value: String,
) -> String {
    let mut p = state.prefs.lock().unwrap();
    let mut next = p.clone();
    let defaults = Preferences::default();
    if name == "all" && value.is_empty() {
        next.bindings = defaults.bindings
    } else if defaults.bindings.contains_key(&name) && (name != "global" || feature("shortcut")) {
        let v = if value.is_empty() {
            defaults.bindings[&name].clone()
        } else {
            value
        };
        if let Some(error) = issue(&p, &name, &v) {
            return error.into();
        }
        next.bindings.insert(name, v);
    } else {
        return "invalid".into();
    }
    commit(&app, &mut p, next).into()
}
#[tauri::command]
pub fn change(app: AppHandle, state: tauri::State<Desktop>, key: String, value: String) -> bool {
    let mut p = state.prefs.lock().unwrap();
    let mut next = p.clone();
    let b = value == "true";
    let boolean = b || value == "false";
    match (key.as_str(), value.as_str()) {
        ("theme", "light" | "dark" | "system") => next.theme = value,
        ("language", "en" | "es" | "system") => next.language = value,
        ("background", _) if boolean && app.tray_by_id("tray").is_some() => next.background = b,
        ("shortcut", _) if boolean && feature("shortcut") => next.shortcut = b,
        ("channel", "stable" | "beta") if updates::can_change(&app) => next.channel = value,
        ("automatic", _) if boolean && updates::can_change(&app) => next.automatic = b,
        ("launch", _) if boolean && feature("launchAtLogin") && packaged() => {
            let manager = app.autolaunch();
            let ok = if b {
                manager.enable()
            } else {
                manager.disable()
            }
            .is_ok();
            changed(&app);
            return ok;
        }
        _ => return false,
    }
    let check = next.automatic && !p.automatic;
    let ok = commit(&app, &mut p, next) == "ok";
    drop(p);
    if ok && check {
        updates::start(&app);
    }
    ok
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn conflicts() {
        let p = Preferences::default();
        assert_eq!(issue(&p, "search", "CommandOrControl+N"), Some("newWindow"));
        assert_eq!(issue(&p, "search", "Alt+F4"), Some("reserved"));
        assert_eq!(issue(&p, "global", "Ctrl+S"), Some("invalid"));
        assert_eq!(issue(&p, "settings", "CommandOrControl+,"), None);
    }
    #[test]
    fn roundtrip() {
        let p = Preferences::default();
        assert_eq!(
            serde_json::from_str::<Preferences>(&serde_json::to_string(&p).unwrap()).unwrap(),
            p
        );
    }
}
