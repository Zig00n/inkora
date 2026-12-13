// Sammelt die Lizenztexte aller mitgelieferten Fremdpakete (npm-Abhängigkeiten + Rust-Crates)
// nach public/third-party-licenses.json; Vite kopiert sie nach dist/, die Einstellungen zeigen sie an.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const LIC = /^(LICEN[CS]E|COPYING|NOTICE|COPYRIGHT|UNLICENSE)/i;
const texts = []; const textIds = new Map(); // gleiche Texte nur einmal speichern
const addText = (t) => {
  const key = t.replace(/\s+/g, ' ').trim();
  if (!textIds.has(key)) { textIds.set(key, texts.length); texts.push(t.trim()); }
  return textIds.get(key);
};
const filesIn = (dir) => fs.readdirSync(dir).filter((f) => LIC.test(f) && fs.statSync(path.join(dir, f)).isFile())
  .sort().map((f) => addText(fs.readFileSync(path.join(dir, f), 'utf8')));
const packages = [];

// npm: Produktionsabhängigkeiten samt ihren Abhängigkeiten
const seen = new Set();
function walkNpm(fromDir, deps) {
  for (const name of Object.keys(deps || {})) {
    let dir = fromDir, pkgDir;
    for (;;) { // Node-Auflösung: node_modules nach oben suchen
      const p = path.join(dir, 'node_modules', name);
      if (fs.existsSync(p)) { pkgDir = p; break; }
      if (dir === root) throw new Error('npm-Paket nicht gefunden: ' + name);
      dir = path.dirname(dir);
    }
    if (seen.has(pkgDir)) continue;
    seen.add(pkgDir);
    const pj = JSON.parse(fs.readFileSync(path.join(pkgDir, 'package.json'), 'utf8'));
    const files = filesIn(pkgDir);
    if (name === 'pdfjs-dist') for (const d of ['cmaps', 'iccs', 'standard_fonts', 'wasm']) files.push(...filesIn(path.join(pkgDir, d))); // werden mit ausgeliefert
    packages.push({ name: pj.name, version: pj.version, license: pj.license || '', files, src: 'npm' });
    walkNpm(pkgDir, pj.dependencies);
  }
}
walkNpm(root, JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).dependencies);

// Rust: alle Crates, die für Windows in die App kompiliert werden (ohne Dev- und Build-Abhängigkeiten)
const meta = JSON.parse(execFileSync('cargo', ['metadata', '--format-version', '1', '--locked',
  '--filter-platform', 'x86_64-pc-windows-msvc', '--filter-platform', 'aarch64-pc-windows-msvc'],
  { cwd: path.join(root, 'src-tauri'), maxBuffer: 1 << 28, encoding: 'utf8' }));
const byId = new Map(meta.packages.map((p) => [p.id, p]));
const nodes = new Map(meta.resolve.nodes.map((n) => [n.id, n]));
const used = new Set(); const todo = [meta.resolve.root];
while (todo.length) {
  const n = nodes.get(todo.pop());
  for (const d of n.deps) if (d.dep_kinds.some((k) => k.kind === null) && !used.has(d.pkg)) { used.add(d.pkg); todo.push(d.pkg); }
}
for (const id of used) {
  const p = byId.get(id);
  const dir = path.dirname(p.manifest_path);
  const files = filesIn(dir);
  if (p.license_file) files.push(addText(fs.readFileSync(path.join(dir, p.license_file), 'utf8')));
  packages.push({ name: p.name, version: p.version, license: p.license || '', files: [...new Set(files)], src: 'crate' });
}

// Crates ohne Lizenzdatei im Paket: Text aus dem Projekt-Repository bzw. dem Schwester-Crate
const pool = (start) => texts.findIndex((t) => t.startsWith(start));
const WEBVIEW2 = addText(MIT('Copyright (c) 2021 Bill Avery')); // github.com/wravery/webview2-rs/LICENSE
const FALLBACK = {
  'webview2-com': WEBVIEW2, 'webview2-com-macros': WEBVIEW2, 'webview2-com-sys': WEBVIEW2,
  'alloc-stdlib': packages.find((p) => p.name === 'alloc-no-stdlib')?.files[0], // gleiches Repo (dropbox/rust-alloc-no-stdlib)
  selectors: pool('Mozilla Public License Version 2.0'),
};
for (const p of packages) if (!p.files.length && FALLBACK[p.name] >= 0) p.files.push(FALLBACK[p.name]);

// Emoji-Liste in src/emoji-data.js stammt aus den Unicode-Daten (scripts/build-emoji.mjs)
packages.push({ name: 'Unicode Emoji-Daten (emoji-test.txt)', version: '', license: 'Unicode-3.0', files: [addText(unicodeLicense())], src: 'data' });

packages.sort((a, b) => a.name.localeCompare(b.name, 'en') || a.version.localeCompare(b.version));
const missing = packages.filter((p) => !p.files.length);
fs.writeFileSync(path.join(root, 'public', 'third-party-licenses.json'), JSON.stringify({ packages, texts }));
console.log(`third-party-licenses.json: ${packages.length} Pakete, ${texts.length} Texte`);
if (missing.length) console.warn('WARNUNG – ohne Lizenztext (FALLBACK in scripts/third-party.mjs ergänzen):', missing.map((p) => p.name).join(', '));

function MIT(copyright) { return `MIT License

${copyright}

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`; }

function unicodeLicense() { return `UNICODE LICENSE V3

COPYRIGHT AND PERMISSION NOTICE

Copyright © 1991-2025 Unicode, Inc.

NOTICE TO USER: Carefully read the following legal agreement. BY DOWNLOADING, INSTALLING, COPYING OR OTHERWISE USING DATA FILES, AND/OR SOFTWARE, YOU UNEQUIVOCALLY ACCEPT, AND AGREE TO BE BOUND BY, ALL OF THE TERMS AND CONDITIONS OF THIS AGREEMENT. IF YOU DO NOT AGREE, DO NOT DOWNLOAD, INSTALL, COPY, DISTRIBUTE OR USE THE DATA FILES OR SOFTWARE.

Permission is hereby granted, free of charge, to any person obtaining a copy of data files and any associated documentation (the "Data Files") or software and any associated documentation (the "Software") to deal in the Data Files or Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, and/or sell copies of the Data Files or Software, and to permit persons to whom the Data Files or Software are furnished to do so, provided that either (a) this copyright and permission notice appear with all copies of the Data Files or Software, or (b) this copyright and permission notice appear in associated Documentation.

THE DATA FILES AND SOFTWARE ARE PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT OF THIRD PARTY RIGHTS.

IN NO EVENT SHALL THE COPYRIGHT HOLDER OR HOLDERS INCLUDED IN THIS NOTICE BE LIABLE FOR ANY CLAIM, OR ANY SPECIAL INDIRECT OR CONSEQUENTIAL DAMAGES, OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THE DATA FILES OR SOFTWARE.

Except as contained in this notice, the name of a copyright holder shall not be used in advertising or otherwise to promote the sale, use or other dealings in these Data Files or Software without prior written authorization of the copyright holder.`; }
