//! Welche Dateien die Oberfläche lesen und schreiben darf: nur solche, die der Nutzer selbst gewählt hat
//! (Dialog, Doppelklick, „Öffnen mit“), jetzt oder früher. Und das sichere Schreiben selbst.
//! Nur Standardbibliothek, damit es sich ohne Tauri testen lässt: rustc --test --edition 2021 src-tauri/src/dateien.rs
use std::collections::HashSet;
use std::fs::{self, File, OpenOptions};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::Mutex;

/// So viele PDFs bleiben über einen Neustart hinweg freigegeben (die Startseite zeigt höchstens 20)
const MERKEN: usize = 200;

pub struct Freigaben {
    datei: Option<PathBuf>,
    jetzt: Mutex<HashSet<String>>,
    /// Es gab die Liste beim Start noch nicht: „Zuletzt geöffnet“ aus der Zeit davor einmal übernehmen
    erster_start: AtomicBool,
}

impl Freigaben {
    pub fn new(datei: Option<PathBuf>) -> Self {
        let neu = datei.as_ref().is_some_and(|f| !f.exists());
        Self { datei, jetzt: Mutex::default(), erster_start: AtomicBool::new(neu) }
    }

    fn gemerkt(&self) -> Vec<String> {
        let text = self.datei.as_ref().and_then(|f| fs::read_to_string(f).ok()).unwrap_or_default();
        text.lines().filter(|l| !l.is_empty()).map(String::from).collect()
    }

    pub fn erlaube(&self, pfade: &[String]) {
        self.jetzt.lock().unwrap().extend(pfade.iter().cloned());
        // Über den Neustart hinweg nur PDFs: ein gespeicherter Anhang (z. B. ein Programm) soll später nicht mehr änderbar sein
        let mut liste: Vec<String> = pfade.iter().filter(|p| p.to_lowercase().ends_with(".pdf") && !p.contains(['\n', '\r'])).cloned().collect();
        if liste.is_empty() {
            return;
        }
        liste.extend(self.gemerkt()); // neu lesen: ein zweites Fenster kann inzwischen ergänzt haben
        let mut schon = HashSet::new();
        liste.retain(|p| schon.insert(p.clone()));
        liste.truncate(MERKEN);
        self.sichern(&liste);
    }

    fn sichern(&self, liste: &[String]) {
        let Some(f) = &self.datei else { return };
        if let Some(d) = f.parent() {
            let _ = fs::create_dir_all(d);
        }
        let _ = schreibe(&f.to_string_lossy(), liste.join("\n").as_bytes());
    }

    /// Liste „Zuletzt geöffnet“ aus der Zeit vor den Freigaben. Wirkt nur beim allerersten Start und nur einmal.
    pub fn uebernehmen(&self, pfade: &[String]) {
        if self.erster_start.swap(false, Ordering::Relaxed) {
            self.erlaube(&pfade.iter().filter(|p| p.to_lowercase().ends_with(".pdf")).cloned().collect::<Vec<_>>());
            if self.datei.as_ref().is_some_and(|f| !f.exists()) {
                self.sichern(&[]);
            }
        }
    }

    pub fn darf_lesen(&self, pfad: &str) -> bool {
        self.jetzt.lock().unwrap().contains(pfad) || self.gemerkt().iter().any(|p| p == pfad)
    }

    /// Auch die Sicherungskopie „….pdf.bak“ neben einer freigegebenen Datei
    pub fn darf_schreiben(&self, pfad: &str) -> bool {
        self.darf_lesen(pfad) || pfad.strip_suffix(".bak").is_some_and(|p| self.darf_lesen(p))
    }
}

/// Erst in eine neue Datei daneben, dann austauschen: ein Absturz hinterlässt nie eine halbe PDF.
/// Zugriffsrechte der vorhandenen Datei bleiben, eine Verknüpfung (Symlink) auch.
pub fn schreibe(pfad: &str, daten: &[u8]) -> io::Result<()> {
    let mut ziel = PathBuf::from(pfad);
    if fs::symlink_metadata(&ziel).is_ok_and(|m| m.file_type().is_symlink()) {
        ziel = fs::canonicalize(&ziel)?;
    }
    let vorher = fs::metadata(&ziel).ok();
    let (tmp, mut f) = neben(&ziel)?;
    #[cfg(unix)]
    if let Some(m) = &vorher {
        let _ = f.set_permissions(m.permissions()); // vor dem Inhalt: er soll nie für andere lesbar sein
    }
    let r = f.write_all(daten);
    drop(f);
    let r = r.and_then(|_| ersetze(&tmp, &ziel, vorher.is_some()));
    // Ging der Austausch schief und fehlt das Original jetzt, bleibt die neue Datei als einzige Kopie liegen
    if r.is_err() && (vorher.is_none() || ziel.exists()) {
        let _ = fs::remove_file(&tmp);
    }
    r
}

/// Neue, garantiert vorher nicht vorhandene Datei im selben Ordner
fn neben(ziel: &Path) -> io::Result<(PathBuf, File)> {
    static NR: AtomicU32 = AtomicU32::new(0);
    let zeit = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_nanos());
    loop {
        let tmp = ziel.with_file_name(format!("~inkora-{:x}-{zeit:x}-{}.tmp", std::process::id(), NR.fetch_add(1, Ordering::Relaxed)));
        match OpenOptions::new().write(true).create_new(true).open(&tmp) {
            Err(e) if e.kind() == io::ErrorKind::AlreadyExists => continue,
            r => return r.map(|f| (tmp, f)),
        }
    }
}

#[cfg(windows)]
fn ersetze(tmp: &Path, ziel: &Path, vorhanden: bool) -> io::Result<()> {
    use std::{ffi::c_void, os::windows::ffi::OsStrExt, ptr::null_mut};
    #[link(name = "kernel32")]
    extern "system" {
        fn ReplaceFileW(alt: *const u16, neu: *const u16, sicherung: *const u16, flags: u32, _a: *mut c_void, _b: *mut c_void) -> i32;
    }
    const IGNORE_MERGE_ERRORS: u32 = 2;
    let w = |p: &Path| p.as_os_str().encode_wide().chain([0]).collect::<Vec<u16>>();
    let (z, t) = (w(ziel), w(tmp));
    // Behält Zugriffsrechte und Herkunftskennzeichen. Geht das nicht (z. B. Netzlaufwerk), einfach umbenennen.
    if vorhanden && unsafe { ReplaceFileW(z.as_ptr(), t.as_ptr(), std::ptr::null(), IGNORE_MERGE_ERRORS, null_mut(), null_mut()) } != 0 {
        return Ok(());
    }
    fs::rename(tmp, ziel)
}

#[cfg(not(windows))]
fn ersetze(tmp: &Path, ziel: &Path, _vorhanden: bool) -> io::Result<()> {
    fs::rename(tmp, ziel)
}

/// Kennzeichnet eine Datei aus fremder Quelle (Anhang einer PDF) wie einen Download: Windows und macOS warnen dann vor dem Öffnen
pub fn markiere_fremd(pfad: &str) {
    #[cfg(windows)]
    let _ = fs::write(format!("{pfad}:Zone.Identifier"), "[ZoneTransfer]\r\nZoneId=3\r\n");
    #[cfg(target_os = "macos")]
    let _ = std::process::Command::new("/usr/bin/xattr").args(["-w", "com.apple.quarantine", "0081;00000000;Inkora;", pfad]).status();
    #[cfg(not(any(windows, target_os = "macos")))]
    let _ = pfad;
}

/// Pfade aus Fehlermeldungen entfernen, bevor sie verschickt werden: sie enthalten Benutzer- und Dateinamen.
/// Lieber zu viel als zu wenig: weg ist alles bis zum nächsten Anführungszeichen oder Zeilenende
pub fn ohne_pfade(t: &str) -> String {
    const ORDNER: [&str; 8] = ["/Users/", "/home/", "/Volumes/", "/private/", "/mnt/", "/media/", "/run/", "/tmp/"];
    let mut aus = String::with_capacity(t.len());
    let mut rest = t;
    let mut davor = ' ';
    while let Some(c) = rest.chars().next() {
        let b = rest.as_bytes();
        let laufwerk = b.len() > 2 && b[0].is_ascii_alphabetic() && b[1] == b':' && (b[2] == b'\\' || b[2] == b'/') && !davor.is_ascii_alphabetic();
        if laufwerk || rest.starts_with("\\\\") || ORDNER.iter().any(|o| rest.starts_with(o)) {
            aus.push_str("<Pfad>");
            let ende = rest.find(|c| matches!(c, '"' | '\'' | '<' | '>' | '|' | '\r' | '\n')).unwrap_or(rest.len());
            rest = &rest[ende..];
            davor = ' ';
        } else {
            aus.push(c);
            davor = c;
            rest = &rest[c.len_utf8()..];
        }
    }
    aus
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn meldungen_ohne_pfade() {
        for (ein, aus) in [
            ("open \"C:\\\\Users\\\\Geheim\\\\Akte 1.pdf\" failed", "open \"<Pfad>\" failed"),
            ("Fehler bei C:/Users/Geheim/Akte.pdf", "Fehler bei <Pfad>"),
            ("Datei \\\\server\\Geheim\\a.pdf\nZeile 2", "Datei <Pfad>\nZeile 2"),
            ("'/home/geheim/Akte.pdf' und '/Users/geheim/x'", "'<Pfad>' und '<Pfad>'"),
            ("file:///media/usb/Geheim.pdf", "file://<Pfad>"),
            ("index out of bounds: the len is 3 but the index is 5", "index out of bounds: the len is 3 but the index is 5"),
            ("src/lib.rs:12:5 äöü 1/2 a:b", "src/lib.rs:12:5 äöü 1/2 a:b"),
        ] {
            assert_eq!(ohne_pfade(ein), aus);
        }
    }

    fn ordner(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("inkora-test-{}-{name}", std::process::id()));
        fs::create_dir_all(&d).unwrap();
        d
    }
    fn s(p: &Path) -> String { p.to_string_lossy().into_owned() }
    fn liste(l: &[&str]) -> Vec<String> { l.iter().map(|x| x.to_string()).collect() }

    #[test]
    fn nur_gewaehlte_dateien() {
        let f = Freigaben::new(Some(ordner("wahl").join("liste.txt")));
        f.erlaube(&liste(&["C:\\a\\eins.pdf", "C:\\a\\bild.png"]));
        assert!(f.darf_lesen("C:\\a\\eins.pdf") && f.darf_schreiben("C:\\a\\eins.pdf") && f.darf_schreiben("C:\\a\\bild.png"));
        assert!(f.darf_schreiben("C:\\a\\eins.pdf.bak"), "Sicherungskopie");
        for p in ["C:\\a\\zwei.pdf", "C:\\a\\eins.pdf:strom", "C:\\a\\..\\a\\eins.pdf", "", ".bak", "C:\\Users\\x\\.inkora-keys\\updater.key"] {
            assert!(!f.darf_lesen(p) && !f.darf_schreiben(p), "{p}");
        }
        assert!(!f.darf_lesen("C:\\a\\eins.pdf.bak"));
    }

    #[test]
    fn pdfs_bleiben_nach_neustart() {
        let l = ordner("neustart").join("tief").join("liste.txt");
        let a = Freigaben::new(Some(l.clone()));
        a.erlaube(&liste(&["/x/eins.pdf", "/x/programm.exe", "/x/zeile\n/etc/passwd.pdf"]));
        a.erlaube(&liste(&["/x/ZWEI.PDF"]));
        let b = Freigaben::new(Some(l.clone())); // auch: zweites Fenster, das gleichzeitig läuft
        assert!(b.darf_lesen("/x/eins.pdf") && b.darf_schreiben("/x/ZWEI.PDF"));
        assert!(!b.darf_lesen("/x/programm.exe") && !b.darf_lesen("/etc/passwd.pdf") && !b.darf_lesen("/x/zeile"));
        b.erlaube(&(0..500).map(|i| format!("/v/{i}.pdf")).collect::<Vec<_>>());
        assert!(b.darf_lesen("/v/499.pdf") && Freigaben::new(Some(l)).gemerkt().len() == MERKEN);
    }

    #[test]
    fn fruehere_liste_nur_einmal() {
        let l = ordner("umzug").join("liste.txt");
        let a = Freigaben::new(Some(l.clone()));
        a.erlaube(&liste(&["/x/start.pdf"])); // Doppelklick auf eine PDF beim ersten Start nach dem Update
        a.uebernehmen(&liste(&["/x/alt.pdf", "/x/geheim.key"]));
        assert!(a.darf_lesen("/x/alt.pdf") && a.darf_lesen("/x/start.pdf") && !a.darf_lesen("/x/geheim.key"));
        a.uebernehmen(&liste(&["/x/spaeter.pdf"]));
        assert!(!a.darf_lesen("/x/spaeter.pdf"));
        let b = Freigaben::new(Some(l));
        b.uebernehmen(&liste(&["/x/spaeter.pdf"]));
        assert!(!b.darf_lesen("/x/spaeter.pdf"));
        // auch ohne Einträge gilt der Umzug danach als erledigt
        let l = ordner("umzug2").join("liste.txt");
        Freigaben::new(Some(l.clone())).uebernehmen(&[]);
        let c = Freigaben::new(Some(l));
        c.uebernehmen(&liste(&["/x/spaeter.pdf"]));
        assert!(!c.darf_lesen("/x/spaeter.pdf"));
    }

    #[test]
    fn schreiben_ersetzt_und_raeumt_auf() {
        let d = ordner("schreiben");
        let z = d.join("Übung (1).pdf");
        schreibe(&s(&z), b"eins").unwrap();
        schreibe(&s(&z), b"zwei").unwrap();
        assert_eq!(fs::read(&z).unwrap(), b"zwei");
        assert!(schreibe(&s(&d.join("gibtsnicht").join("a.pdf")), b"x").is_err());
        assert_eq!(fs::read_dir(&d).unwrap().count(), 1, "Reste liegen geblieben");
    }

    #[test]
    fn vorbereitete_temp_datei_bleibt_unberuehrt() {
        let d = ordner("temp");
        let z = d.join("a.pdf");
        fs::write(d.join("a.pdf.inkora-tmp"), b"fremd").unwrap();
        schreibe(&s(&z), b"neu").unwrap();
        assert_eq!(fs::read(d.join("a.pdf.inkora-tmp")).unwrap(), b"fremd");
        assert_eq!(fs::read(&z).unwrap(), b"neu");
    }

    #[cfg(windows)]
    #[test]
    fn eigenschaften_bleiben() {
        let d = ordner("rechte");
        let z = s(&d.join("a.pdf"));
        fs::write(&z, b"alt").unwrap();
        // eigene Rechte: nur der aktuelle Nutzer, nichts vom Ordner geerbt
        let nutzer = std::env::var("USERNAME").unwrap();
        let icacls = |args: &[&str]| String::from_utf8_lossy(&std::process::Command::new("icacls").arg(&z).args(args).output().unwrap().stdout).into_owned();
        icacls(&["/inheritance:r", "/grant:r", &format!("{nutzer}:F")]);
        let vorher = icacls(&[]);
        markiere_fremd(&z);
        schreibe(&z, b"neu").unwrap();
        assert_eq!(fs::read(&z).unwrap(), b"neu");
        assert_eq!(icacls(&[]), vorher);
        assert!(fs::read_to_string(format!("{z}:Zone.Identifier")).unwrap().contains("ZoneId=3"));
    }

    #[cfg(unix)]
    #[test]
    fn eigenschaften_bleiben() {
        use std::os::unix::fs::{symlink, PermissionsExt};
        let d = ordner("rechte");
        let (z, l) = (d.join("a.pdf"), d.join("link.pdf"));
        fs::write(&z, b"alt").unwrap();
        fs::set_permissions(&z, fs::Permissions::from_mode(0o600)).unwrap();
        symlink(&z, &l).unwrap();
        schreibe(&s(&l), b"neu").unwrap();
        assert_eq!(fs::read(&z).unwrap(), b"neu");
        assert_eq!(fs::metadata(&z).unwrap().permissions().mode() & 0o777, 0o600);
        assert!(fs::symlink_metadata(&l).unwrap().file_type().is_symlink());
    }
}
