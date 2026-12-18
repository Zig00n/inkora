# Inkora

[English](../README.md) · [Deutsch](README.de.md) · [Français](README.fr.md) · [Español](README.es.md) · **Italiano** · [Português (Brasil)](README.pt.md) · [Nederlands](README.nl.md) · [Polski](README.pl.md) · [Türkçe](README.tr.md) · [Русский](README.ru.md) · [Українська](README.uk.md) · [中文（简体）](README.zh.md) · [日本語](README.ja.md) · [한국어](README.ko.md)

App per annotare PDF e prendere appunti per Windows, macOS e Linux (Tauri 2 + PDF.js + pdf-lib). Disponibile in 14 lingue.

## Download

In [Releases](https://github.com/Zig00n/inkora/releases/latest): `.exe` per Windows, `.dmg` per macOS (Intel e Apple Silicon), `.AppImage` o `.deb` per Linux (x64).

**macOS, primo avvio:** l’app non è autenticata da Apple. Trascina Inkora dal `.dmg` in «Applicazioni» e aprila; chiudi l’avviso.
Poi Impostazioni di Sistema → Privacy e sicurezza → in fondo «Apri comunque».

**Linux:** rendi eseguibile l’`.AppImage` (`chmod +x Inkora_*.AppImage`) e avvialo; si aggiorna da solo. Installa il `.deb` su Ubuntu/Debian con `sudo apt install ./Inkora_*.deb`; per aggiornare, installa la nuova versione.

## Come vengono salvate le annotazioni

Al salvataggio, le annotazioni vengono scritte in un livello PDF a parte «Inkora-Anmerkungen» («annotazioni Inkora» in tedesco) –
ogni programma PDF le mostra. I tratti a mano libera (penna, evidenziatore, pressione) sono lì veri
tracciati vettoriali e restano nitidi a qualsiasi zoom; così anche linee, rettangoli ed ellissi; testo, timbri e immagini sono incorporati come immagine. Inoltre nel PDF è salvato un file
`inkora-anmerkungen.json` («annotazioni Inkora» in tedesco), dal quale Inkora rende tutto di nuovo **modificabile** all’apertura.
«Esporta come PDF appiattito» tralascia i dati modificabili (per la condivisione).
I segnalibri stanno nello stesso file JSON (solo Inkora li mostra); gli allegati propri sono salvati come
normali allegati PDF. Un documento può contenere pagine di più PDF (`page.src`).

## Licenza

Inkora può essere usato gratuitamente, ma non modificato né offerto come prodotto proprio. Valgono le [condizioni d’uso](../LICENSE.md) ([traduzione italiana](LICENSE.it.md); fa fede solo la versione tedesca).
