# Inkora

[English](../README.md) · [Deutsch](README.de.md) · [Français](README.fr.md) · [Español](README.es.md) · [Italiano](README.it.md) · [Português (Brasil)](README.pt.md) · [Nederlands](README.nl.md) · **Polski** · [Türkçe](README.tr.md) · [Русский](README.ru.md) · [Українська](README.uk.md) · [中文（简体）](README.zh.md) · [日本語](README.ja.md) · [한국어](README.ko.md)

Aplikacja do adnotacji w PDF i notatek dla Windows, macOS i Linux (Tauri 2 + PDF.js + pdf-lib). Dostępna w 14 językach.

## Pobieranie

W [Releases](https://github.com/Zig00n/inkora/releases/latest): `.exe` dla Windows, `.dmg` dla macOS (Intel i Apple Silicon), `.AppImage` lub `.deb` dla Linuxa (x64).

**macOS, pierwsze uruchomienie:** aplikacja nie jest poświadczona przez Apple. Przeciągnij Inkora z `.dmg` do „Aplikacje” i otwórz; zamknij ostrzeżenie.
Następnie Ustawienia systemowe → Prywatność i ochrona → na samym dole „Otwórz mimo to”.

**Linux:** nadaj plikowi `.AppImage` prawo wykonywania (`chmod +x Inkora_*.AppImage`) i uruchom go; aktualizuje się sam. Pakiet `.deb` zainstaluj na Ubuntu/Debianie poleceniem `sudo apt install ./Inkora_*.deb`; aktualizacja przez zainstalowanie nowej wersji.

## Jak zapisywane są adnotacje

Przy zapisie adnotacje trafiają do osobnej warstwy PDF „Inkora-Anmerkungen” (po niemiecku „adnotacje Inkora”) –
pokazuje je każdy program PDF. Kreski odręczne (pióro, zakreślacz, nacisk) są tam prawdziwymi
ścieżkami wektorowymi i pozostają ostre przy każdym powiększeniu; podobnie linie, prostokąty i elipsy; tekst, pieczątki i obrazy są osadzone jako obraz. Dodatkowo w PDF zapisywany jest plik
`inkora-anmerkungen.json` (po niemiecku „adnotacje Inkora”), z którego Inkora przy otwieraniu przywraca wszystko jako **edytowalne**.
„Eksportuj jako spłaszczony PDF” pomija dane do edycji (do udostępniania).
Zakładki są w tym samym pliku JSON (pokazuje je tylko Inkora); własne załączniki są zapisywane jako
zwykłe załączniki PDF. Dokument może zawierać strony z kilku plików PDF (`page.src`).

## Licencja

Z Inkora można korzystać bezpłatnie, ale nie wolno jej zmieniać ani oferować jako własnego produktu. Obowiązują [warunki korzystania](../LICENSE.md) ([tłumaczenie polskie](LICENSE.pl.md); prawnie wiążąca jest tylko wersja niemiecka).
