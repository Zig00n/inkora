# Inkora

**English** · [Deutsch](docs/README.de.md) · [Français](docs/README.fr.md) · [Español](docs/README.es.md) · [Italiano](docs/README.it.md) · [Português (Brasil)](docs/README.pt.md) · [Nederlands](docs/README.nl.md) · [Polski](docs/README.pl.md) · [Türkçe](docs/README.tr.md) · [Русский](docs/README.ru.md) · [Українська](docs/README.uk.md) · [中文（简体）](docs/README.zh.md) · [日本語](docs/README.ja.md) · [한국어](docs/README.ko.md)

PDF annotation and note-taking app for Windows, macOS and Linux (Tauri 2 + PDF.js + pdf-lib). Available in 14 languages.

## Download

Under [Releases](https://github.com/Zig00n/inkora/releases/latest): `.exe` for Windows, `.dmg` for macOS (Intel and Apple Silicon), `.AppImage` or `.deb` for Linux (x64).

**macOS, first start:** The app is not notarized by Apple. Drag Inkora from the `.dmg` into "Applications" and open it; close the warning.
Then System Settings → Privacy & Security → at the very bottom "Open Anyway".

**Linux:** Make the `.AppImage` executable (`chmod +x Inkora_*.AppImage`) and start it; it updates itself. Install the `.deb` on Ubuntu/Debian with `sudo apt install ./Inkora_*.deb`; update there by installing the new version.

## How annotations are saved

When saving, annotations are written into a separate PDF layer "Inkora-Anmerkungen" (German for "Inkora annotations") –
every PDF program shows them. Freehand strokes (pen, highlighter, pressure) are real
vector paths there and stay sharp at any zoom; so are lines, rectangles and ellipses; text, stamps and images are embedded as images. In addition, a file
`inkora-anmerkungen.json` (German for "Inkora annotations") is stored in the PDF, from which Inkora restores everything as **editable** when opening.
"Export as flat PDF" leaves out the editable data (for sharing).
Bookmarks are stored in the same JSON file (only Inkora shows them); your own attachments are saved as
normal PDF attachments. A document can contain pages from several PDFs (`page.src`).

## License

Inkora may be used free of charge, but not modified or offered as your own product. The [terms of use](LICENSE.md) apply ([English translation](docs/LICENSE.en.md); only the German version is legally binding).
