# Inkora

[English](../README.md) · [Deutsch](README.de.md) · [Français](README.fr.md) · [Español](README.es.md) · [Italiano](README.it.md) · [Português (Brasil)](README.pt.md) · [Nederlands](README.nl.md) · [Polski](README.pl.md) · [Türkçe](README.tr.md) · [Русский](README.ru.md) · [Українська](README.uk.md) · [中文（简体）](README.zh.md) · [日本語](README.ja.md) · **한국어**

Windows, macOS, Linux용 PDF 주석 및 노트 앱입니다 (Tauri 2 + PDF.js + pdf-lib). 14개 언어를 지원합니다.

## 다운로드

[Releases](https://github.com/Zig00n/inkora/releases/latest)에서: Windows는 `.exe`, macOS(Intel 및 Apple Silicon)는 `.dmg`, Linux(x64)는 `.AppImage` 또는 `.deb`.

**macOS 첫 실행:** 이 앱은 Apple의 공증을 받지 않았습니다. `.dmg`에서 Inkora를 "응용 프로그램"으로 끌어다 놓고 연 다음 경고를 닫으세요.
그런 다음 시스템 설정 → 개인정보 보호 및 보안 → 맨 아래 "그래도 열기".

**Linux:** `.AppImage`에 실행 권한을 주고(`chmod +x Inkora_*.AppImage`) 실행하세요. 스스로 업데이트됩니다. Ubuntu/Debian에서는 `.deb`를 `sudo apt install ./Inkora_*.deb`로 설치하고, 새 버전을 설치해 업데이트합니다.

## 주석 저장 방식

저장할 때 주석은 별도의 PDF 레이어 "Inkora-Anmerkungen" (독일어로 "Inkora 주석")에 기록됩니다.
모든 PDF 프로그램에서 볼 수 있습니다. 손글씨 선(펜, 형광펜, 필압)은 그 안에서 실제
벡터 경로이며 어떤 배율에서도 선명합니다. 선, 사각형, 타원도 마찬가지입니다. 텍스트, 스탬프, 이미지는 이미지로 포함됩니다. 또한 PDF 안에
`inkora-anmerkungen.json` (독일어로 "Inkora 주석") 파일이 저장되어 Inkora가 열 때 모든 것을 다시 **편집 가능**하게 만듭니다.
"평면화된 PDF로 내보내기"는 편집용 데이터를 빼고 저장합니다(공유용).
책갈피는 같은 JSON 파일에 있으며(Inkora만 표시), 직접 첨부한 파일은
일반 PDF 첨부 파일로 저장됩니다. 한 문서에 여러 PDF의 페이지를 담을 수 있습니다(`page.src`).

## 라이선스

Inkora는 무료로 사용할 수 있지만 수정하거나 자신의 제품으로 제공할 수 없습니다. [이용 약관](../LICENSE.md)이 적용됩니다([한국어 번역](LICENSE.ko.md). 법적 효력은 독일어판에만 있습니다).
