mod haptics;

use std::path::PathBuf;
use std::sync::Mutex;
use tauri::ipc::{InvokeBody, Request, Response};
use tauri::{Emitter, Manager};

/// macOS reicht zu öffnende Dateien als Ereignis. Some(liste) = Oberfläche noch nicht bereit, sammeln.
struct PendingFiles(Mutex<Option<Vec<String>>>);

/// Eigener Datenordner, wie Tauri ihn wählt: Windows %APPDATA%, macOS ~/Library/Application Support, Linux $XDG_DATA_HOME bzw. ~/.local/share
fn app_dir() -> Option<PathBuf> {
    let home = || std::env::var_os("HOME").map(PathBuf::from);
    let base = if cfg!(windows) {
        std::env::var_os("APPDATA").map(PathBuf::from)
    } else if cfg!(target_os = "macos") {
        home().map(|h| h.join("Library").join("Application Support"))
    } else {
        std::env::var_os("XDG_DATA_HOME").map(PathBuf::from).or_else(|| home().map(|h| h.join(".local").join("share")))
    };
    base.map(|b| b.join("app.inkora.desktop"))
}

/// Einstellung „Neue PDF öffnen in“: Datei, damit sie schon vor dem Fensterstart lesbar ist.
fn open_mode_file() -> Option<PathBuf> {
    app_dir().map(|d| d.join("open-mode.txt"))
}

/// "tabs" = neue PDFs als Tab im offenen Fenster, "windows" = jede PDF in eigenem Programmfenster
#[tauri::command]
fn set_open_mode(mode: String) -> Result<(), String> {
    let f = open_mode_file().ok_or("Kein AppData-Ordner")?;
    if let Some(dir) = f.parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    std::fs::write(f, mode).map_err(|e| e.to_string())
}

/// Absturzberichte (Sentry) nur mit Zustimmung: Datei vorhanden = erlaubt. Als Datei, damit es schon vor dem Fenster gilt.
fn crash_file() -> Option<PathBuf> {
    app_dir().map(|d| d.join("crash-reports"))
}

static CRASH_OK: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// Aus den Einstellungen: Zustimmung merken und sofort wirken lassen (Abschalten verwirft jeden weiteren Bericht)
#[tauri::command]
fn set_crash_reports(on: bool) -> Result<(), String> {
    CRASH_OK.store(on, std::sync::atomic::Ordering::Relaxed);
    let f = crash_file().ok_or("Kein AppData-Ordner")?;
    if on {
        if let Some(dir) = f.parent() {
            std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
        }
        std::fs::write(f, "on").map_err(|e| e.to_string())
    } else {
        match std::fs::remove_file(f) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.to_string()),
            _ => Ok(()),
        }
    }
}

/// Nur zum Prüfen der Einrichtung: löst absichtlich einen Absturz im Rust-Kern aus
#[tauri::command]
fn test_crash() {
    panic!("Inkora Test-Absturz (Rust)");
}

fn init_sentry() -> sentry::ClientInitGuard {
    CRASH_OK.store(crash_file().is_some_and(|f| f.exists()), std::sync::atomic::Ordering::Relaxed);
    let mut o = sentry::ClientOptions::default();
    o.release = Some(concat!("inkora@", env!("CARGO_PKG_VERSION")).into());
    o.send_default_pii = false;
    o.before_send = Some(std::sync::Arc::new(|mut e| {
        if !CRASH_OK.load(std::sync::atomic::Ordering::Relaxed) {
            return None;
        }
        e.server_name = None; // Rechnername
        // Ohne Angabe nimmt Sentry die IP der Verbindung und leitet daraus Stadt/Land ab: leere Adresse vorgeben
        e.user = Some(sentry::User { ip_address: Some(sentry::protocol::IpAddress::Exact([0, 0, 0, 0].into())), ..Default::default() });
        Some(e)
    }));
    sentry::init(("https://003d342f5d64f25059e18c5421a3a43d@o4512594584731648.ingest.de.sentry.io/4512594611077200", o))
}

fn pdf_args(args: impl Iterator<Item = String>) -> Vec<String> {
    args.filter(|a| a.to_lowercase().ends_with(".pdf")).collect()
}

/// Liest eine Datei und gibt die Bytes ohne JSON-Umweg zurück (schnell auch bei großen PDFs).
#[tauri::command]
fn read_file(path: String) -> Result<Response, String> {
    std::fs::read(&path)
        .map(Response::new)
        .map_err(|e| format!("Datei konnte nicht gelesen werden: {e}"))
}

/// Schreibt Bytes (roher Request-Body) in die Datei aus dem Header "x-path".
/// Erst in eine Temp-Datei, dann umbenennen, damit ein Absturz nie eine halbe PDF hinterlässt.
#[tauri::command]
fn write_file(request: Request<'_>) -> Result<(), String> {
    let path = request
        .headers()
        .get("x-path")
        .and_then(|v| v.to_str().ok())
        .map(|s| percent_decode(s))
        .ok_or("Pfad fehlt")?;
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("Ungültige Daten".into());
    };
    let tmp = format!("{path}.inkora-tmp");
    std::fs::write(&tmp, bytes).map_err(|e| format!("Speichern fehlgeschlagen: {e}"))?;
    std::fs::rename(&tmp, &path).map_err(|e| {
        let _ = std::fs::remove_file(&tmp);
        format!("Speichern fehlgeschlagen (Datei evtl. in anderem Programm geöffnet): {e}")
    })
}

/// Windows-Einstellungsseite „Stift und Windows Ink“ (obere Stifttaste wird dort belegt)
#[tauri::command]
fn open_pen_settings() -> Result<(), String> {
    #[cfg(windows)]
    {
        std::process::Command::new("explorer.exe").arg("ms-settings:pen").spawn().map(|_| ()).map_err(|e| e.to_string())
    }
    #[cfg(not(windows))]
    {
        Err("Nur unter Windows".into())
    }
}

/// Vorlage für ein neues Notizbuch direkt aus dem Dateimanager (roher Request-Body = PDF):
/// Windows: Explorer-Kontextmenü „Neu“ (HKCU, ohne Adminrechte), Linux: Vorlagen-Ordner (GNOME/KDE „Neues Dokument“).
#[tauri::command]
fn set_new_template(request: Request<'_>) -> Result<(), String> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("Ungültige Daten".into());
    };
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let dir = app_dir().ok_or("Kein AppData-Ordner")?;
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let file = dir.join("Inkora-Notizbuch.pdf");
        std::fs::write(&file, bytes).map_err(|e| e.to_string())?;
        let reg = |args: &[&str]| {
            std::process::Command::new("reg.exe")
                .args(args)
                .creation_flags(0x0800_0000) // CREATE_NO_WINDOW: kein aufblitzendes Konsolenfenster
                .output()
                .map_err(|e| e.to_string())
        };
        // „Neu“ liest .pdf\<Dateityp>\ShellNew (wie Office) und bei manchen Systemen .pdf\ShellNew: beide setzen
        let progid = reg(&["query", r"HKCR\.pdf", "/ve"])
            .ok()
            .and_then(|o| String::from_utf8_lossy(&o.stdout).lines().find_map(|l| l.split("REG_SZ").nth(1).map(|v| v.trim().to_string())))
            .filter(|v| !v.is_empty() && !v.contains('\\'));
        let mut keys = vec![r"HKCU\Software\Classes\.pdf\ShellNew".to_string()];
        if let Some(p) = progid {
            keys.push(format!(r"HKCU\Software\Classes\.pdf\{p}\ShellNew"));
        }
        let path = file.to_string_lossy().to_string();
        for key in &keys {
            for (name, val) in [("FileName", path.as_str()), ("ItemName", "Inkora-Notizbuch")] {
                if !reg(&["add", key, "/v", name, "/t", "REG_SZ", "/d", val, "/f"])?.status.success() {
                    return Err("Eintrag in der Registry fehlgeschlagen".into());
                }
            }
        }
        // Zwischenspeicher der „Neu“-Liste verwerfen, Windows baut ihn neu auf
        let _ = reg(&["delete", r"HKCU\Software\Microsoft\Windows\CurrentVersion\Explorer\Discardable\PostSetup\ShellNew", "/f"]);
    }
    #[cfg(target_os = "linux")]
    {
        let out = std::process::Command::new("xdg-user-dir").arg("TEMPLATES").output().map_err(|e| e.to_string())?;
        let dir = PathBuf::from(String::from_utf8_lossy(&out.stdout).trim());
        let home = std::env::var_os("HOME").map(PathBuf::from);
        // ohne eigenen Vorlagen-Ordner liefert xdg-user-dir das Home-Verzeichnis: dort nichts ablegen
        if dir.as_os_str().is_empty() || Some(&dir) == home.as_ref() {
            return Ok(());
        }
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        std::fs::write(dir.join("Inkora-Notizbuch.pdf"), bytes).map_err(|e| e.to_string())?;
    }
    #[cfg(target_os = "macos")]
    let _ = bytes; // macOS hat kein „Neu“-Menü im Finder
    Ok(())
}

/// „Neu → PDF-Dokument“ systemweit (HKLM) ein- oder austragen: manche Windows-Versionen lesen „Neu“ nur von dort.
/// Braucht einmal Administratorrechte (Windows fragt per UAC). Liefert, ob der Eintrag danach vorhanden ist.
#[tauri::command]
fn shell_new_machine(on: bool) -> Result<bool, String> {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let run = |exe: &str, args: &[&str]| {
            std::process::Command::new(exe).args(args).creation_flags(0x0800_0000).output().map_err(|e| e.to_string())
        };
        let progid = run("reg.exe", &["query", r"HKCR\.pdf", "/ve"])?
            .stdout;
        let progid = String::from_utf8_lossy(&progid).lines().find_map(|l| l.split("REG_SZ").nth(1).map(|v| v.trim().to_string()))
            .filter(|v| !v.is_empty() && !v.contains(['\\', '\'']))
            .ok_or("PDF-Dateityp nicht gefunden")?;
        let key = format!(r"HKLM\Software\Classes\.pdf\{progid}\ShellNew");
        let file = app_dir().ok_or("Kein AppData-Ordner")?.join("Inkora-Notizbuch.pdf").to_string_lossy().replace('\'', "''");
        let args = if on { format!("'add','{key}','/v','FileName','/d','{file}','/f'") } else { format!("'delete','{key}','/f'") };
        // reg.exe mit „Als Administrator ausführen“; -Wait, damit danach geprüft werden kann
        run("powershell.exe", &["-NoProfile", "-WindowStyle", "Hidden", "-Command",
            &format!("Start-Process reg.exe -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList {args}")])?;
        Ok(run("reg.exe", &["query", &key, "/v", "FileName"])?.status.success())
    }
    #[cfg(not(windows))]
    {
        let _ = on;
        Err("Nur unter Windows".into())
    }
}

/// PDF-Pfad, mit dem die App gestartet wurde (Doppelklick im Explorer / "Öffnen mit").
#[tauri::command]
fn startup_files(pending: tauri::State<PendingFiles>) -> Vec<String> {
    let mut files = pdf_args(std::env::args().skip(1));
    files.extend(pending.0.lock().unwrap().take().unwrap_or_default());
    files
}

fn percent_decode(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(b) = u8::from_str_radix(&s[i + 1..i + 3], 16) {
                out.push(b);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// Eigenes Menü: ⌘Q läuft über „Fenster schließen“, damit nach ungespeicherten Änderungen gefragt wird.
/// „Widerrufen“ fehlt bewusst, ⌘Z verarbeitet Inkora selbst.
/// Texte in der Reihenfolge von MAC_MENU; bis die Oberfläche ihre Sprache meldet (set_menu_texts), deutsch.
#[cfg(target_os = "macos")]
const MAC_MENU: [&str; 11] = ["Inkora beenden", "Inkora ausblenden", "Andere ausblenden", "Bearbeiten", "Ausschneiden", "Kopieren", "Einsetzen", "Alles auswählen", "Fenster", "Im Dock ablegen", "Vollbild"];

#[cfg(target_os = "macos")]
fn mac_menu(app: &tauri::AppHandle, texts: &[String]) -> tauri::Result<tauri::menu::Menu<tauri::Wry>> {
    use tauri::menu::{Menu, MenuItem, PredefinedMenuItem as P, Submenu};
    let t = |i: usize| texts.get(i).map_or(MAC_MENU[i], |s| s.as_str());
    let quit = MenuItem::with_id(app, "quit", t(0), true, Some("Cmd+Q"))?;
    let inkora = Submenu::with_items(app, "Inkora", true, &[
        &P::hide(app, Some(t(1)))?, &P::hide_others(app, Some(t(2)))?, &P::separator(app)?, &quit,
    ])?;
    let edit = Submenu::with_items(app, t(3), true, &[
        &P::cut(app, Some(t(4)))?, &P::copy(app, Some(t(5)))?, &P::paste(app, Some(t(6)))?, &P::select_all(app, Some(t(7)))?,
    ])?;
    let window = Submenu::with_items(app, t(8), true, &[
        &P::minimize(app, Some(t(9)))?, &P::fullscreen(app, Some(t(10)))?,
    ])?;
    Menu::with_items(app, &[&inkora, &edit, &window])
}

/// Mac-Menüleiste in der Sprache der Oberfläche (auf anderen Systemen ohne Wirkung)
#[tauri::command]
fn set_menu_texts(app: tauri::AppHandle, texts: Vec<String>) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    mac_menu(&app, &texts).and_then(|m| app.set_menu(m)).map_err(|e| e.to_string())?;
    #[cfg(not(target_os = "macos"))]
    let _ = (app, texts);
    Ok(())
}

/// Linux: WebKitGTK meldet einen Stift als Maus und ohne Druck. GTK selbst kennt Gerät und Druck:
/// hier mitlesen (WebKit bekommt das Ereignis trotzdem) und an die Oberfläche geben, die es in die Zeiger-Ereignisse einträgt.
#[cfg(target_os = "linux")]
fn linux_pen(app: &tauri::App) {
    use gtk::gdk::{prelude::DeviceExt, AxisUse, EventType, InputSource};
    use gtk::prelude::WidgetExt;
    let Some(win) = app.get_webview_window("main") else { return };
    let target = win.clone();
    let _ = win.with_webview(move |wv| {
        let last = std::cell::Cell::new((255u8, -1.0f64));
        wv.inner().connect_event(move |_, ev| {
            if matches!(ev.event_type(), EventType::MotionNotify | EventType::ButtonPress | EventType::ButtonRelease) {
                if let Some(dev) = ev.source_device() {
                    // 0 = Maus/Touchpad, 1 = Stift, 2 = Radierer-Ende
                    let kind: u8 = match dev.source() { InputSource::Pen => 1, InputSource::Eraser => 2, _ => 0 };
                    let p = if kind > 0 { (ev.axis(AxisUse::Pressure).unwrap_or(0.5) * 1000.0).round() / 1000.0 } else { 0.5 };
                    if last.get() != (kind, p) {
                        last.set((kind, p));
                        let _ = target.eval(format!("window.__gtkPen?.({kind},{p})"));
                    }
                }
            }
            gtk::glib::Propagation::Proceed
        });
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let _sentry = init_sentry(); // hält den Berichts-Client bis zum Ende offen
    let tabs = open_mode_file()
        .and_then(|f| std::fs::read_to_string(f).ok())
        .map_or(true, |m| m.trim() != "windows");
    let mut builder = tauri::Builder::default();
    #[cfg(target_os = "macos")]
    {
        builder = builder.menu(|app| mac_menu(app, &[])).on_menu_event(|app, e| {
            if e.id().as_ref() == "quit" {
                if let Some(w) = app.get_webview_window("main") {
                    let _ = w.close();
                }
            }
        });
    }
    if tabs && !cfg!(target_os = "macos") {
        // Zweiter Start (z. B. Doppelklick auf PDF): Dateien an das offene Fenster geben, dort als Tab öffnen
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
            let _ = app.emit("open-files", pdf_args(args.into_iter().skip(1)));
        }));
    }
    builder
        .manage(PendingFiles(Mutex::new(Some(Vec::new()))))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_autostart::init(tauri_plugin_autostart::MacosLauncher::LaunchAgent, None))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin({
            // Fenstergröße, Position und „maximiert“ merken (Vollbild bewusst nicht: die Präsentation nutzt es)
            use tauri_plugin_window_state::{Builder, StateFlags};
            Builder::new().with_state_flags(StateFlags::SIZE | StateFlags::POSITION | StateFlags::MAXIMIZED).build()
        })
        .setup(|app| {
            // Hauptfenster hier statt aus der Konfiguration ("create": false): nur so darf die Seite die
            // Zwischenablage lesen (Rechtsklick → Einfügen von Bildern aus anderen Programmen)
            let cfg = app.config().app.windows.iter().find(|w| w.label == "main").cloned().expect("Fenster „main“ fehlt in tauri.conf.json");
            tauri::WebviewWindowBuilder::from_config(app.handle(), &cfg)?.enable_clipboard_access().build()?;
            #[cfg(target_os = "linux")]
            linux_pen(app);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![read_file, write_file, startup_files, set_open_mode, set_crash_reports, test_crash, open_pen_settings, set_new_template, shell_new_machine, set_menu_texts, haptics::pen_haptic])
        .build(tauri::generate_context!())
        .expect("Fehler beim Starten von Inkora")
        .run(|_app, _event| {
            // macOS: Doppelklick auf eine PDF / „Öffnen mit“
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Opened { urls } = _event {
                let files = pdf_args(urls.iter().filter_map(|u| u.to_file_path().ok()).map(|p| p.to_string_lossy().into_owned()));
                let state = _app.state::<PendingFiles>();
                let mut pending = state.0.lock().unwrap();
                match pending.as_mut() {
                    Some(list) => list.extend(files),
                    None => {
                        let _ = _app.emit("open-files", files);
                    }
                }
            }
        });
}
