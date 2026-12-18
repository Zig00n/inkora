// Sprache der Oberfläche. Der Code bleibt deutsch; für andere Sprachen übersetzt ein MutationObserver alle UI-Texte,
// die im DOM erscheinen (Text, title, placeholder), per Tabelle (en.js, locales/*.js) – Dokumentinhalte bleiben unberührt.
// shortcut: Texte, die nicht in der Tabelle stehen, bleiben deutsch – fehlende einfach dort ergänzen.
import en from './en.js';
import LOCALES from './locales/index.js';

/** Alle Sprachen, die Inkora kann – Name in der jeweiligen Sprache */
export const LANG_NAMES = { de: 'Deutsch', en: 'English', fr: 'Français', es: 'Español', it: 'Italiano', pt: 'Português (Brasil)', nl: 'Nederlands', pl: 'Polski', tr: 'Türkçe', ru: 'Русский', uk: 'Українська', zh: '中文（简体）', ja: '日本語', ko: '한국어' };
export const SYS_LANG = (navigator.language || 'en').toLowerCase().split('-')[0];

/** Installierte Sprachen (Weg: alle stecken in der App, „installiert“ = in der Auswahl). Ohne Wahl: Englisch + Systemsprache */
export function installedLangs(s) {
  if (s.langs?.length) return s.langs.filter((l) => LANG_NAMES[l]);
  return [...new Set(['en', ...(LANG_NAMES[SYS_LANG] ? [SYS_LANG] : []), ...(LANG_NAMES[s.lang] ? [s.lang] : [])])];
}
/** Einstellungen → tatsächliche Sprache */
export function resolveLang(s) {
  const l = installedLangs(s);
  return l.includes(s.lang) ? s.lang : l.includes(SYS_LANG) ? SYS_LANG : l.includes('en') ? 'en' : l[0] || 'en';
}

// Texte mit Zahlen/Namen darin: Muster (deutsch) – die Ersetzungen stehen je Sprache in derselben Reihenfolge
export const RULE_PATTERNS = [
  /^Seite (\d+) von (\d+)$/,
  /^Seite (\d+)$/,
  /^Seite (\d+) drehen$/,
  /^S\. (\d+)/,
  /^Breite ([\d.,]+)$/,
  /^Kamera (\d+)$/,
  /^Nach Seite (\d+) einfügen$/,
  /^(\d+) von (\d+) Seiten ausgewählt$/,
  /^Bereiche wie „1-3, 5, 8-“ · (\d+) Seiten$/,
  /^Speichere … Seite (\d+)\/(\d+)$/,
  /^Bereite Druck vor … (\d+)\/(\d+)$/,
  /^„(.+)“ wurde geändert\.$/,
  /^Seiten aus „(.+)“ einfügen$/,
  /^(\d+) Anmerkung\(en\) durchgestrichen – .*$/,
  /^(\d+) Anmerkungen auf allen Seiten werden entfernt\. .*$/,
  /^(\d+) Datei\(en\), (\d+) Seiten zusammengefasst – .*$/,
  /^Höchstens (\d+) Farben\. .*$/,
  /^Öffne „(.*)$/,
  /^Neue Seite \(Standard: (.*)$/,
  /^Neue Seite: (.*)$/,
  /^Radius ([\d.,]+) mm$/,
  /^Überschrift (\d)$/,
  /^(#\w+) – ziehen: anordnen · Rechtsklick: ändern, entfernen$/,
];
export const KEY_PATTERNS = [/\bStrg\b/g, /\bUmschalt\b/g, /\bEntf\b/g, /\bLeertaste\b/g, /\bMausrad\b/g, /\bBild([↑↓])/g];
const EN = {
  strings: en,
  rules: [
    'Page $1 of $2',
    'Page $1',
    'Rotate page $1',
    'p. $1',
    'Width $1',
    'Camera $1',
    'Insert after page $1',
    '$1 of $2 pages selected',
    'Ranges like “1-3, 5, 8-” · $1 pages',
    'Saving … page $1/$2',
    'Preparing print … $1/$2',
    '“$1” has been changed.',
    'Insert pages from “$1”',
    '$1 annotation(s) scratched out – Ctrl+Z brings them back, your line then stays',
    '$1 annotations on all pages will be removed. Ctrl+Z undoes it.',
    '$1 file(s), $2 pages merged – save with Ctrl+S',
    'At most $1 colors. Remove one first (right-click the color).',
    'Opening “$1',
    'New page (default: $1',
    'New page: $1',
    'Radius $1 mm',
    'Heading $1',
    '$1 – drag: reorder · right-click: change, remove',
  ],
  keys: ['Ctrl', 'Shift', 'Del', 'Space', 'mouse wheel', 'Page$1'],
  paste: 'Paste',
};
let L = null; // aktive Sprache (null = Deutsch)

const SKIP = '.notr, .obj-layer, .tb, [contenteditable], .sb-annots, .sb-outline';

function tr(s) {
  const t = s.trim();
  if (!t || !/[A-Za-zÄÖÜäöüß]/.test(t)) return s;
  let r = L.strings[t];
  if (r == null) RULE_PATTERNS.some((re, i) => re.test(t) && L.rules[i] != null && ((r = t.replace(re, L.rules[i])), true));
  if (r == null) { // kurze QuickInfo-Form („Stift“ aus „Stift (P)“) oder nur Tastenkürzel
    if (/^[\w+\-−↑↓ /]+$/.test(t) && /\b(Strg|Umschalt|Entf|Leertaste|Bild[↑↓])\b|Bild[↑↓]/.test(t)) r = t;
    else return s;
  }
  KEY_PATTERNS.forEach((re, i) => { r = r.replace(re, L.keys[i] ?? EN.keys[i]); });
  return s.replace(t, r);
}

function walk(n) {
  if (n.nodeType === 3) {
    if (n.parentElement?.closest(SKIP)) return;
    const v = n.nodeValue === 'Einfügen' && n.parentElement?.closest('.mi') ? L.paste : tr(n.nodeValue); // im Menü = Strg+V, als Reiter = „Insert“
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

/** lang: Sprachcode aus resolveLang() */
export function initI18n(lang) {
  document.documentElement.lang = lang;
  L = lang === 'en' ? EN : LOCALES[lang] || null;
  if (!L) return lang;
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
export const t = (s) => (L ? s.replace(/^(\*?)(.+?)( – Inkora)?$/, (m, a, b, c = '') => a + tr(b) + c) : s);
