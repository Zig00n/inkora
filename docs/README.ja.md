# Inkora

[English](../README.md) · [Deutsch](README.de.md) · [Français](README.fr.md) · [Español](README.es.md) · [Italiano](README.it.md) · [Português (Brasil)](README.pt.md) · [Nederlands](README.nl.md) · [Polski](README.pl.md) · [Türkçe](README.tr.md) · [Русский](README.ru.md) · [Українська](README.uk.md) · [中文（简体）](README.zh.md) · **日本語** · [한국어](README.ko.md)

Windows、macOS、Linux 向けの PDF 注釈・ノートアプリです（Tauri 2 + PDF.js + pdf-lib）。14 言語に対応しています。

## ダウンロード

[Releases](https://github.com/Zig00n/inkora/releases/latest) から: Windows は `.exe`、macOS（Intel と Apple Silicon）は `.dmg`、Linux（x64）は `.AppImage` または `.deb`。

**macOS の初回起動:** このアプリは Apple の公証を受けていません。`.dmg` から Inkora を「アプリケーション」にドラッグして開き、警告を閉じます。
次に システム設定 → プライバシーとセキュリティ → 一番下の「このまま開く」。

**Linux:** `.AppImage` に実行権限を付けて（`chmod +x Inkora_*.AppImage`）起動します。自動で更新されます。Ubuntu/Debian では `.deb` を `sudo apt install ./Inkora_*.deb` でインストールし、新しいバージョンをインストールして更新します。

## 注釈の保存方法

保存すると、注釈は独立した PDF レイヤー「Inkora-Anmerkungen」 (ドイツ語で「Inkora の注釈」)に書き込まれます。
どの PDF ソフトでも表示されます。手書きの線（ペン、蛍光ペン、筆圧）は本物の
ベクターパスで、どのズームでも鮮明です。直線、四角形、楕円も同様です。テキスト、スタンプ、画像は画像として埋め込まれます。さらに PDF 内に
`inkora-anmerkungen.json` (ドイツ語で「Inkora の注釈」) が保存され、Inkora は開くときにそこからすべてを再び**編集可能**にします。
「フラット化した PDF として書き出し」は編集用データを含めません（共有用）。
しおりは同じ JSON ファイルに保存され（Inkora だけが表示）、自分で添付したファイルは
通常の PDF 添付ファイルとして保存されます。1 つのドキュメントに複数の PDF のページを含められます（`page.src`）。

## ライセンス

Inkora は無料で使えますが、改変したり自分の製品として提供したりすることはできません。[利用規約](../LICENSE.md)が適用されます（[日本語訳](LICENSE.ja.md)。法的に有効なのはドイツ語版のみです）。
