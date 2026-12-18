# Inkora

[English](../README.md) · [Deutsch](README.de.md) · [Français](README.fr.md) · [Español](README.es.md) · [Italiano](README.it.md) · **Português (Brasil)** · [Nederlands](README.nl.md) · [Polski](README.pl.md) · [Türkçe](README.tr.md) · [Русский](README.ru.md) · [Українська](README.uk.md) · [中文（简体）](README.zh.md) · [日本語](README.ja.md) · [한국어](README.ko.md)

App de anotação de PDF e anotações para Windows, macOS e Linux (Tauri 2 + PDF.js + pdf-lib). Disponível em 14 idiomas.

## Baixar

Em [Releases](https://github.com/Zig00n/inkora/releases/latest): `.exe` para Windows, `.dmg` para macOS (Intel e Apple Silicon), `.AppImage` ou `.deb` para Linux (x64).

**macOS, primeira execução:** o app não é autenticado pela Apple. Arraste o Inkora do `.dmg` para «Aplicativos» e abra-o; feche o aviso.
Depois Ajustes do Sistema → Privacidade e Segurança → bem embaixo «Abrir Mesmo Assim».

**Linux:** torne o `.AppImage` executável (`chmod +x Inkora_*.AppImage`) e inicie-o; ele se atualiza sozinho. Instale o `.deb` no Ubuntu/Debian com `sudo apt install ./Inkora_*.deb`; para atualizar, instale a nova versão.

## Como as anotações são salvas

Ao salvar, as anotações são gravadas em uma camada PDF própria «Inkora-Anmerkungen» («anotações do Inkora» em alemão) –
qualquer programa de PDF as exibe. Traços à mão livre (caneta, marca-texto, pressão) são ali
caminhos vetoriais reais e ficam nítidos em qualquer zoom; assim como linhas, retângulos e elipses; texto, carimbos e imagens ficam embutidos como imagem. Além disso, um arquivo
`inkora-anmerkungen.json` («anotações do Inkora» em alemão) é guardado no PDF, a partir do qual o Inkora torna tudo **editável** de novo ao abrir.
«Exportar como PDF achatado» deixa de fora os dados editáveis (para compartilhar).
Os marcadores ficam no mesmo arquivo JSON (só o Inkora os mostra); anexos próprios são salvos como
anexos PDF normais. Um documento pode conter páginas de vários PDFs (`page.src`).

## Licença

O Inkora pode ser usado gratuitamente, mas não alterado nem oferecido como produto próprio. Valem os [termos de uso](../LICENSE.md) ([tradução em português](LICENSE.pt.md); só a versão alemã é juridicamente vinculante).
