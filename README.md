# Inkora

PDF-Annotations- und Notiz-App für Windows und macOS (Tauri 2 + PDF.js + pdf-lib).

## Herunterladen

Unter [Releases](https://github.com/Zig00n/inkora/releases/latest): `.exe` für Windows, `.dmg` für macOS (Intel und Apple Silicon).

**macOS, beim ersten Start:** Die App ist nicht von Apple beglaubigt. Inkora aus der `.dmg` in „Programme“ ziehen und öffnen; die Warnung schließen.
Dann Systemeinstellungen → Datenschutz & Sicherheit → ganz unten „Dennoch öffnen“.

## Entwickeln

```powershell
npm install          # einmalig
npm run tauri dev    # App im Entwicklungsmodus (Änderungen sofort sichtbar)
npm run tauri build  # Installer bauen
```

## Version veröffentlichen

Version in `src-tauri/tauri.conf.json` und `Cargo.toml` erhöhen, unter Windows signiert bauen (`TAURI_SIGNING_PRIVATE_KEY`), committen, dann
`node scripts/release.mjs "Was ist neu"`. Das Skript lässt GitHub die Mac-App bauen (`.github/workflows/macos.yml`), signiert das Update lokal
und veröffentlicht beide Systeme gemeinsam.

## Aufbau

| Datei | Inhalt |
|---|---|
| `src/main.js` | App: Tabs, Werkzeugleiste, Tastenkürzel, Zwischenablage, Notizen, Laser, Präsentation |
| `src/viewer.js` | Seitenanzeige, Zoom, Lazy-Rendering, Ebenen (PDF / Marker / Objekte / Tinte / Auswahl) |
| `src/input.js` | Zeiger-Eingabe aller Werkzeuge (Stiftdruck, Radiergummi-Ende, Auswahl, Griffe) |
| `src/textedit.js` | OneNote-artige Textfelder: Tabellen, Tab-Taste, To-dos, Formatierung, Rechtschreibung |
| `src/draw.js` | Zeichnen, Treffertest, Geometrie, Seitenmuster |
| `src/export.js` | Speichern als PDF (eigene Ebene + eingebettete Daten), Drucken |
| `src/sidebar.js` | Miniaturen, Gliederung, Anmerkungsliste, Suche |
| `src/settings.js` | Designs, Farben, Hintergrundbild, Größen |
| `src/pages.js` | Seiten einfügen/löschen/drehen/verschieben, PDFs einfügen, Seiten extrahieren/kopieren |
| `src/textsel.js` | PDF-Text auswählen (Markieren, Kopieren), Auto-Snap, Durchstreich-Geste |
| `src/features.js` | Neu-Dialog, Dateien zusammenfassen, Kopf-/Fußzeilen, Seitenzahlen, Wasserzeichen, Kamera, Anhänge, Wiederherstellen, .bak |
| `src/onenote.js` | AutoKorrektur, Rechnen beim Tippen („12*3=“), automatische Listen, Freihand → Form |
| `src-tauri/src/lib.rs` | Dateizugriff (schnell, binär), Start-Datei aus dem Explorer |

## Wie Anmerkungen gespeichert werden

Beim Speichern werden die Anmerkungen in eine eigene PDF-Ebene „Inkora-Anmerkungen“ geschrieben –
jedes PDF-Programm zeigt sie an. Freihand-Striche (Stift, Textmarker, Druckstärke) sind dort echte
Vektorpfade und bleiben in jedem Zoom scharf; ebenso Linien, Rechtecke und Ellipsen; Text, Stempel und Bilder liegen als Bild darin. Zusätzlich liegt eine Datei
`inkora-anmerkungen.json` im PDF, aus der Inkora beim Öffnen alles wieder **bearbeitbar** herstellt.
„Als flache PDF exportieren“ lässt die bearbeitbaren Daten weg (zum Weitergeben).
Lesezeichen stehen in derselben JSON-Datei (nur Inkora zeigt sie), eigene Anhänge werden als
normale PDF-Anhänge gespeichert. Ein Dokument kann Seiten aus mehreren PDFs enthalten (`page.src`).

## Lizenz

Inkora darf kostenlos benutzt, aber nicht verändert oder als eigenes Produkt angeboten werden. Es gelten die [Nutzungsbedingungen](LICENSE.md).
