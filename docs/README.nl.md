# Inkora

[English](../README.md) · [Deutsch](README.de.md) · [Français](README.fr.md) · [Español](README.es.md) · [Italiano](README.it.md) · [Português (Brasil)](README.pt.md) · **Nederlands** · [Polski](README.pl.md) · [Türkçe](README.tr.md) · [Русский](README.ru.md) · [Українська](README.uk.md) · [中文（简体）](README.zh.md) · [日本語](README.ja.md) · [한국어](README.ko.md)

App voor PDF-aantekeningen en notities voor Windows, macOS en Linux (Tauri 2 + PDF.js + pdf-lib). Beschikbaar in 14 talen.

## Downloaden

Onder [Releases](https://github.com/Zig00n/inkora/releases/latest): `.exe` voor Windows, `.dmg` voor macOS (Intel en Apple Silicon), `.AppImage` of `.deb` voor Linux (x64).

**macOS, eerste start:** de app is niet door Apple genotariseerd. Sleep Inkora uit de `.dmg` naar „Apps” en open hem; sluit de waarschuwing.
Dan Systeeminstellingen → Privacy en beveiliging → helemaal onderaan „Toch openen”.

**Linux:** maak de `.AppImage` uitvoerbaar (`chmod +x Inkora_*.AppImage`) en start hem; hij werkt zichzelf bij. Installeer de `.deb` op Ubuntu/Debian met `sudo apt install ./Inkora_*.deb`; bijwerken door de nieuwe versie te installeren.

## Hoe aantekeningen worden opgeslagen

Bij het opslaan worden aantekeningen in een eigen PDF-laag „Inkora-Anmerkungen” (Duits voor „Inkora-aantekeningen”) geschreven –
elk PDF-programma toont ze. Vrije lijnen (pen, markeerstift, druk) zijn daar echte
vectorpaden en blijven bij elke zoom scherp; net als lijnen, rechthoeken en ellipsen; tekst, stempels en afbeeldingen zitten er als afbeelding in. Daarnaast staat er een bestand
`inkora-anmerkungen.json` (Duits voor „Inkora-aantekeningen”) in de PDF, waarmee Inkora bij het openen alles weer **bewerkbaar** maakt.
„Exporteren als platte PDF” laat de bewerkbare gegevens weg (om te delen).
Bladwijzers staan in hetzelfde JSON-bestand (alleen Inkora toont ze); eigen bijlagen worden als
normale PDF-bijlagen opgeslagen. Een document kan pagina’s uit meerdere PDF’s bevatten (`page.src`).

## Licentie

Inkora mag gratis worden gebruikt, maar niet worden gewijzigd of als eigen product worden aangeboden. De [gebruiksvoorwaarden](../LICENSE.md) gelden ([Nederlandse vertaling](LICENSE.nl.md); alleen de Duitse versie is juridisch bindend).
