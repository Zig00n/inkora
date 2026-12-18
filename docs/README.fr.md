# Inkora

[English](../README.md) · [Deutsch](README.de.md) · **Français** · [Español](README.es.md) · [Italiano](README.it.md) · [Português (Brasil)](README.pt.md) · [Nederlands](README.nl.md) · [Polski](README.pl.md) · [Türkçe](README.tr.md) · [Русский](README.ru.md) · [Українська](README.uk.md) · [中文（简体）](README.zh.md) · [日本語](README.ja.md) · [한국어](README.ko.md)

Application d’annotation de PDF et de prise de notes pour Windows, macOS et Linux (Tauri 2 + PDF.js + pdf-lib). Disponible en 14 langues.

## Télécharger

Dans les [Releases](https://github.com/Zig00n/inkora/releases/latest) : `.exe` pour Windows, `.dmg` pour macOS (Intel et Apple Silicon), `.AppImage` ou `.deb` pour Linux (x64).

**macOS, premier lancement :** l’app n’est pas notarisée par Apple. Glissez Inkora depuis le `.dmg` dans « Applications » et ouvrez-la ; fermez l’avertissement.
Puis Réglages Système → Confidentialité et sécurité → tout en bas « Ouvrir quand même ».

**Linux :** rendez le `.AppImage` exécutable (`chmod +x Inkora_*.AppImage`) et lancez-le ; il se met à jour tout seul. Installez le `.deb` sur Ubuntu/Debian avec `sudo apt install ./Inkora_*.deb` ; pour mettre à jour, installez la nouvelle version.

## Comment les annotations sont enregistrées

À l’enregistrement, les annotations sont écrites dans un calque PDF distinct « Inkora-Anmerkungen (« annotations Inkora » en allemand) » –
tout lecteur PDF les affiche. Les traits à main levée (stylo, surligneur, pression) y sont de vrais
chemins vectoriels et restent nets à tout niveau de zoom ; de même pour les lignes, rectangles et ellipses ; le texte, les tampons et les images y sont intégrés comme images. En plus, un fichier
`inkora-anmerkungen.json` (« annotations Inkora » en allemand) est stocké dans le PDF, à partir duquel Inkora rend tout de nouveau **modifiable** à l’ouverture.
« Exporter en PDF aplati » omet les données modifiables (pour le partage).
Les signets sont dans le même fichier JSON (seul Inkora les affiche) ; vos pièces jointes sont enregistrées comme
pièces jointes PDF normales. Un document peut contenir des pages de plusieurs PDF (`page.src`).

## Licence

Inkora peut être utilisé gratuitement, mais pas modifié ni proposé comme votre propre produit. Les [conditions d’utilisation](../LICENSE.md) s’appliquent ([traduction française](LICENSE.fr.md) ; seule la version allemande fait foi).
