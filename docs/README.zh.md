# Inkora

[English](../README.md) · [Deutsch](README.de.md) · [Français](README.fr.md) · [Español](README.es.md) · [Italiano](README.it.md) · [Português (Brasil)](README.pt.md) · [Nederlands](README.nl.md) · [Polski](README.pl.md) · [Türkçe](README.tr.md) · [Русский](README.ru.md) · [Українська](README.uk.md) · **中文（简体）** · [日本語](README.ja.md) · [한국어](README.ko.md)

适用于 Windows、macOS 和 Linux 的 PDF 批注和笔记应用（Tauri 2 + PDF.js + pdf-lib）。支持 14 种语言。

## 下载

在 [Releases](https://github.com/Zig00n/inkora/releases/latest) 中：Windows 用 `.exe`，macOS（Intel 和 Apple Silicon）用 `.dmg`，Linux（x64）用 `.AppImage` 或 `.deb`。

**macOS 首次启动：** 本应用未经 Apple 公证。将 Inkora 从 `.dmg` 拖到“应用程序”并打开；关闭警告。
然后打开 系统设置 → 隐私与安全性 → 最底部的“仍要打开”。

**Linux：** 将 `.AppImage` 设为可执行（`chmod +x Inkora_*.AppImage`）并启动；它会自动更新。在 Ubuntu/Debian 上用 `sudo apt install ./Inkora_*.deb` 安装 `.deb`；更新时安装新版本即可。

## 批注如何保存

保存时，批注会写入单独的 PDF 图层“Inkora-Anmerkungen” (德语，意为“Inkora 批注”)——
任何 PDF 程序都能显示。手绘笔画（钢笔、荧光笔、压感）在其中是真正的
矢量路径，任何缩放下都保持清晰；直线、矩形和椭圆也是如此；文本、印章和图片以图像形式嵌入。此外，PDF 中还保存了一个
`inkora-anmerkungen.json` (德语，意为“Inkora 批注”) 文件，Inkora 打开时会据此把所有内容恢复为**可编辑**。
“导出为扁平化 PDF”会省略可编辑数据（用于分享）。
书签保存在同一个 JSON 文件中（只有 Inkora 显示）；你自己的附件保存为
普通 PDF 附件。一个文档可以包含来自多个 PDF 的页面（`page.src`）。

## 许可

Inkora 可免费使用，但不得修改或作为自己的产品提供。适用[使用条款](../LICENSE.md)（[中文翻译](LICENSE.zh.md)；仅德文版本具有法律效力）。
