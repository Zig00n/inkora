// Erzeugt aus LICENSE.md die Textfassung für die Zustimmungsseite im Installer (UTF-8 mit BOM, CRLF – so liest NSIS Umlaute richtig).
// Windows zeigt sie in der Sprache des Installers (windows/hooks.nsh): oben die Übersetzung, darunter das verbindliche deutsche Original.
import fs from 'node:fs';
const at = (p) => new URL('../' + p, import.meta.url), LANGS = ['en', 'es', 'fr', 'it', 'ja', 'ko', 'nl', 'pl', 'pt', 'ru', 'tr', 'uk', 'zh'];
const text = (p) => fs.readFileSync(at(p), 'utf8').replace(/^﻿/, '').replace(/\r\n/g, '\n').replace(/^#+ /gm, '').replace(/^> /gm, '').replace(/\*\*/g, '').replace(/ ?([(（])\[LICENSE\.md\]\([^)]*\)([)）])/g, '').trim();
const write = (p, t) => fs.writeFileSync(at(p), '﻿' + t.replace(/\n/g, '\r\n') + '\r\n');
const de = text('LICENSE.md');
write('src-tauri/license.txt', de);
fs.mkdirSync(at('src-tauri/windows/license/'), { recursive: true });
write('src-tauri/windows/license/de.txt', de);
for (const l of LANGS) write(`src-tauri/windows/license/${l}.txt`, `${text(`docs/LICENSE.${l}.md`)}\n\n\n${'_'.repeat(40)}\n\n${de}`);
