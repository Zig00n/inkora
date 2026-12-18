# Inkora

[English](../README.md) · **Deutsch** · [Français](README.fr.md) · [Español](README.es.md) · [Italiano](README.it.md) · [Português (Brasil)](README.pt.md) · [Nederlands](README.nl.md) · [Polski](README.pl.md) · [Türkçe](README.tr.md) · [Русский](README.ru.md) · [Українська](README.uk.md) · [中文（简体）](README.zh.md) · [日本語](README.ja.md) · [한국어](README.ko.md)

PDF-Annotations- und Notiz-App für Windows, macOS und Linux (Tauri 2 + PDF.js + pdf-lib). In 14 Sprachen verfügbar.

## Herunterladen

Unter [Releases](https://github.com/Zig00n/inkora/releases/latest): `.exe` für Windows, `.dmg` für macOS (Intel und Apple Silicon), `.AppImage` oder `.deb` für Linux (x64).

**macOS, beim ersten Start:** Die App ist nicht von Apple beglaubigt. Inkora aus der `.dmg` in „Programme“ ziehen und öffnen; die Warnung schließen.
Dann Systemeinstellungen → Datenschutz & Sicherheit → ganz unten „Dennoch öffnen“.

**Linux:** Das `.AppImage` ausführbar machen (`chmod +x Inkora_*.AppImage`) und starten; es aktualisiert sich selbst. Das `.deb` für Ubuntu/Debian mit `sudo apt install ./Inkora_*.deb` installieren; Updates dort durch Installieren der neuen Version.

## Wie Anmerkungen gespeichert werden

Beim Speichern werden die Anmerkungen in eine eigene PDF-Ebene „Inkora-Anmerkungen“ geschrieben –
jedes PDF-Programm zeigt sie an. Freihand-Striche (Stift, Textmarker, Druckstärke) sind dort echte
Vektorpfade und bleiben in jedem Zoom scharf; ebenso Linien, Rechtecke und Ellipsen; Text, Stempel und Bilder liegen als Bild darin. Zusätzlich liegt eine Datei
`inkora-anmerkungen.json` im PDF, aus der Inkora beim Öffnen alles wieder **bearbeitbar** herstellt.
„Als flache PDF exportieren“ lässt die bearbeitbaren Daten weg (zum Weitergeben).
Lesezeichen stehen in derselben JSON-Datei (nur Inkora zeigt sie), eigene Anhänge werden als
normale PDF-Anhänge gespeichert. Ein Dokument kann Seiten aus mehreren PDFs enthalten (`page.src`).

## Lizenz

Inkora darf kostenlos benutzt, aber nicht verändert oder als eigenes Produkt angeboten werden. Es gelten die [Nutzungsbedingungen](../LICENSE.md).
