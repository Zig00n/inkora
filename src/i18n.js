// Sprache der Oberfläche. Der Code bleibt deutsch; für Englisch übersetzt ein MutationObserver alle UI-Texte,
// die im DOM erscheinen (Text, title, placeholder), per Tabelle in en.js – Dokumentinhalte bleiben unberührt.
// shortcut: Texte, die nicht in en.js stehen, bleiben deutsch – fehlende einfach dort ergänzen.
import en from './en.js';

// Texte mit Zahlen/Namen darin
const RULES = [
  [/^Seite (\d+) von (\d+)$/, 'Page $1 of $2'], [/^Seite (\d+)$/, 'Page $1'], [/^Seite (\d+) drehen$/, 'Rotate page $1'], [/^S\. (\d+)/, 'p. $1'],
  [/^Breite ([\d.,]+)$/, 'Width $1'], [/^Kamera (\d+)$/, 'Camera $1'], [/^Nach Seite (\d+) einfügen$/, 'Insert after page $1'],
  [/^(\d+) von (\d+) Seiten ausgewählt$/, '$1 of $2 pages selected'], [/^Bereiche wie „1-3, 5, 8-“ · (\d+) Seiten$/, 'Ranges like “1-3, 5, 8-” · $1 pages'],
  [/^Speichere … Seite (\d+)\/(\d+)$/, 'Saving … page $1/$2'], [/^Bereite Druck vor … (\d+)\/(\d+)$/, 'Preparing print … $1/$2'],
  [/^„(.+)“ wurde geändert\.$/, '“$1” has been changed.'], [/^Seiten aus „(.+)“ einfügen$/, 'Insert pages from “$1”'],
  [/^(\d+) Anmerkung\(en\) durchgestrichen – .*$/, '$1 annotation(s) scratched out – Ctrl+Z brings them back, your line then stays'],
  [/^(\d+) Anmerkungen auf allen Seiten werden entfernt\. .*$/, '$1 annotations on all pages will be removed. Ctrl+Z undoes it.'],
  [/^(\d+) Datei\(en\), (\d+) Seiten zusammengefasst – .*$/, '$1 file(s), $2 pages merged – save with Ctrl+S'],
  [/^Höchstens (\d+) Farben\. .*$/, 'At most $1 colors. Remove one first (right-click the color).'],
  [/^Öffne „(.*)$/, 'Opening “$1'], [/^Neue Seite \(Standard: (.*)$/, 'New page (default: $1'], [/^Neue Seite: (.*)$/, 'New page: $1'],
  [/^Radius ([\d.,]+) mm$/, 'Radius $1 mm'], [/^Überschrift (\d)$/, 'Heading $1'],
  [/^(#\w+) – ziehen: anordnen · Rechtsklick: ändern, entfernen$/, '$1 – drag: reorder · right-click: change, remove'],
];
const KEYS = [[/\bStrg\b/g, 'Ctrl'], [/\bUmschalt\b/g, 'Shift'], [/\bEntf\b/g, 'Del'], [/\bLeertaste\b/g, 'Space'], [/\bMausrad\b/g, 'mouse wheel'], [/\bBild([↑↓])/g, 'Page$1']];
const SKIP = '.obj-layer, .tb, [contenteditable], .sb-annots, .sb-outline';

function tr(s) {
  const t = s.trim();
  if (!t || !/[A-Za-zÄÖÜäöüß]/.test(t)) return s;
  let r = en[t];
  if (r == null) for (const [re, to] of RULES) if (re.test(t)) { r = t.replace(re, to); break; }
  if (r == null) { // kurze QuickInfo-Form („Stift“ aus „Stift (P)“) oder nur Tastenkürzel
    if (/^[\w+\-−↑↓ /]+$/.test(t) && /\b(Strg|Umschalt|Entf|Leertaste|Bild[↑↓])\b|Bild[↑↓]/.test(t)) r = t;
    else return s;
  }
  for (const [re, to] of KEYS) r = r.replace(re, to);
  return s.replace(t, r);
}

function walk(n) {
  if (n.nodeType === 3) {
    if (n.parentElement?.closest(SKIP)) return;
    const v = n.nodeValue === 'Einfügen' && n.parentElement?.closest('.mi') ? 'Paste' : tr(n.nodeValue); // im Menü = Strg+V, als Reiter = „Insert“
    if (v !== n.nodeValue) n.nodeValue = v;
  } else if (n.nodeType === 1) {
    if (n.closest(SKIP)) return;
    for (const a of ['title', 'placeholder', 'aria-label']) {
      const old = n.getAttribute(a);
      if (old) { const v = tr(old); if (v !== old) n.setAttribute(a, v); }
    }
    for (const c of n.childNodes) walk(c);
  }
}

/** lang: 'auto' | 'de' | 'en' → tatsächliche Sprache */
export function initI18n(lang) {
  if (!lang || lang === 'auto') lang = /^de\b/i.test(navigator.language || 'de') ? 'de' : 'en';
  document.documentElement.lang = lang;
  if (lang !== 'en') return lang;
  walk(document.body);
  new MutationObserver((ms) => {
    for (const m of ms) {
      if (m.type === 'childList') m.addedNodes.forEach(walk);
      else if (m.type === 'characterData') walk(m.target);
      else walk(m.target.nodeType === 1 ? m.target : m.target.parentElement); // geänderter title o. ä.
    }
  }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['title', 'placeholder', 'aria-label'] });
  return lang;
}

/** Für Stellen außerhalb des DOM (z. B. native Dialoge) */
export const t = (s) => (document.documentElement.lang === 'en' ? s.replace(/^(\*?)(.+?)( – Inkora)?$/, (m, a, b, c = '') => a + tr(b) + c) : s);
