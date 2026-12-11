// Erzeugt src/emoji-data.js aus der offiziellen Unicode-Liste (einmalig bzw. bei neuer Unicode-Version).
// Aufruf: node scripts/build-emoji.mjs
import fs from 'node:fs';

const MAX_VERSION = 15.1; // neuere Emojis zeigen Windows 11 und ältere macOS nur als Kästchen

const NAMES = {
  'Smileys & Emotion': 'Smileys & Gefühle', 'People & Body': 'Menschen & Körper', 'Animals & Nature': 'Tiere & Natur',
  'Food & Drink': 'Essen & Trinken', 'Travel & Places': 'Reisen & Orte', Activities: 'Aktivitäten',
  Objects: 'Objekte', Symbols: 'Symbole', Flags: 'Flaggen',
};
const txt = await (await fetch('https://unicode.org/Public/emoji/latest/emoji-test.txt')).text();
const groups = [];
let cur = null;
for (const line of txt.split('\n')) {
  const g = line.match(/^# group: (.+)/);
  if (g) { cur = NAMES[g[1].trim()] ? { name: NAMES[g[1].trim()], list: [] } : null; if (cur) groups.push(cur); continue; }
  const m = line.match(/^([0-9A-F ]+);\s*fully-qualified\s*#\s*\S+\s+E([\d.]+)/);
  if (!m || !cur || +m[2] > MAX_VERSION) continue;
  const cps = m[1].trim().split(' ').map((c) => parseInt(c, 16));
  if (cps.some((c) => c >= 0x1f3fb && c <= 0x1f3ff)) continue; // keine Hautfarben-Varianten
  cur.list.push(String.fromCodePoint(...cps));
}
const version = txt.match(/# Version: ([\d.]+)/)?.[1];
if (groups.length !== 9 || groups.some((g) => !g.list.length)) throw new Error('Unerwartetes Format der Unicode-Liste');
const out = `// Erzeugt von scripts/build-emoji.mjs aus emoji-test.txt (Unicode ${version}, Emojis bis Version ${MAX_VERSION}). Nicht von Hand ändern.\n` +
  `export const EMOJI_GROUPS = ${JSON.stringify(groups.map((g) => [g.name, g.list.join(' ')]), null, 0).replace(/\],\[/g, '],\n  [')};\n`;
fs.writeFileSync(new URL('../src/emoji-data.js', import.meta.url), out);
console.log(`Unicode ${version}:`, groups.map((g) => `${g.name} ${g.list.length}`).join(', '));
