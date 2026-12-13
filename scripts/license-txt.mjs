// Erzeugt aus LICENSE.md die Textfassung für die Zustimmungsseite im Windows-Installer (UTF-8 mit BOM, CRLF – so liest NSIS Umlaute richtig)
import fs from 'node:fs';
const md = fs.readFileSync(new URL('../LICENSE.md', import.meta.url), 'utf8');
const txt = md.replace(/^#+ /gm, '').replace(/\*\*/g, '').replace(/\r?\n/g, '\r\n');
fs.writeFileSync(new URL('../src-tauri/license.txt', import.meta.url), '﻿' + txt);
