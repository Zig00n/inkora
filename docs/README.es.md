# Inkora

[English](../README.md) · [Deutsch](README.de.md) · [Français](README.fr.md) · **Español** · [Italiano](README.it.md) · [Português (Brasil)](README.pt.md) · [Nederlands](README.nl.md) · [Polski](README.pl.md) · [Türkçe](README.tr.md) · [Русский](README.ru.md) · [Українська](README.uk.md) · [中文（简体）](README.zh.md) · [日本語](README.ja.md) · [한국어](README.ko.md)

Aplicación de anotación de PDF y toma de notas para Windows, macOS y Linux (Tauri 2 + PDF.js + pdf-lib). Disponible en 14 idiomas.

## Descargar

En [Releases](https://github.com/Zig00n/inkora/releases/latest): `.exe` para Windows, `.dmg` para macOS (Intel y Apple Silicon), `.AppImage` o `.deb` para Linux (x64).

**macOS, primer inicio:** la app no está notarizada por Apple. Arrastra Inkora desde el `.dmg` a «Aplicaciones» y ábrela; cierra la advertencia.
Luego Ajustes del Sistema → Privacidad y seguridad → abajo del todo «Abrir igualmente».

**Linux:** haz ejecutable el `.AppImage` (`chmod +x Inkora_*.AppImage`) e inícialo; se actualiza solo. Instala el `.deb` en Ubuntu/Debian con `sudo apt install ./Inkora_*.deb`; para actualizar, instala la nueva versión.

## Cómo se guardan las anotaciones

Al guardar, las anotaciones se escriben en una capa PDF propia «Inkora-Anmerkungen» («anotaciones de Inkora» en alemán) –
cualquier programa de PDF las muestra. Los trazos a mano alzada (pluma, marcador, presión) son allí
trazados vectoriales reales y se ven nítidos con cualquier zoom; igual que las líneas, rectángulos y elipses; el texto, los sellos y las imágenes van incrustados como imagen. Además, se guarda en el PDF un archivo
`inkora-anmerkungen.json` («anotaciones de Inkora» en alemán) con el que Inkora vuelve a hacer todo **editable** al abrirlo.
«Exportar como PDF plano» omite los datos editables (para compartir).
Los marcadores están en el mismo archivo JSON (solo Inkora los muestra); los adjuntos propios se guardan como
adjuntos PDF normales. Un documento puede contener páginas de varios PDF (`page.src`).

## Licencia

Inkora se puede usar gratis, pero no modificar ni ofrecer como producto propio. Se aplican las [condiciones de uso](../LICENSE.md) ([traducción al español](LICENSE.es.md); solo la versión alemana es jurídicamente vinculante).
