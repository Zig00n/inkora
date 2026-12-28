// Sprache der Oberfläche. Der Code bleibt deutsch; für andere Sprachen übersetzt ein MutationObserver alle UI-Texte,
// die im DOM erscheinen (Text, title, placeholder), per Tabelle (en.js, locales/*.js) – Dokumentinhalte bleiben unberührt.
// shortcut: Texte, die nicht in der Tabelle stehen, bleiben deutsch – fehlende einfach dort ergänzen.
import en from './en.js';
import LOCALES from './locales/index.js';

/** Alle Sprachen, die Inkora kann – Name in der jeweiligen Sprache */
export const LANG_NAMES = { de: 'Deutsch', en: 'English', fr: 'Français', es: 'Español', it: 'Italiano', pt: 'Português (Brasil)', nl: 'Nederlands', pl: 'Polski', tr: 'Türkçe', ru: 'Русский', uk: 'Українська', zh: '中文（简体）', ja: '日本語', ko: '한국어' };
export const SYS_LANG = (navigator.language || 'en').toLowerCase().split('-')[0];

/** Einstellungen → tatsächliche Sprache: gewählte, sonst Systemsprache, sonst Englisch */
export function resolveLang(s) {
  return LANG_NAMES[s.lang] ? s.lang : LANG_NAMES[SYS_LANG] ? SYS_LANG : 'en';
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
  /^Neue Seite \(Standard: (.*)\)$/,
  /^Neue Seite: (.*)$/,
  /^Radius ([\d.,]+) mm$/,
  /^Überschrift (\d)$/,
  /^(#\w+) – ziehen: anordnen · Rechtsklick: ändern, entfernen$/,
  /^(\d+) Anhang\/Anhänge hinzugefügt$/,
  /^Breite (.+) – ziehen: anordnen · Rechtsklick: entfernen$/,
  /^Zeichen „(.+)“ verstehe ich nicht$/,
  /^Variable „(.+)“ fehlt oben$/,
  /^Feld (.+) gibt es bei (\d+) Variablen nicht$/,
  /^Bitte (\d+) bis (\d+) Variablen angeben\.$/,
  /^(\d+) Seiten gelöscht – Strg\+Z macht es rückgängig$/,
  /^„(.+)“ konnte nicht eingefügt werden: (.*)$/,
  /^(\d+) Seite\(n\) eingefügt$/,
  /^„(.+)“ konnte nicht geöffnet werden: (.*)$/,
  /^(\d+) Seite\(n\) kopiert$/,
  /^Inkora enthält (\d+) Bestandteile anderer Urheber\. Sie stehen unter den folgenden Lizenzen:$/,
  /^(\d+) Einstellungen werden übernommen\. Deine aktuellen Einstellungen werden dabei ersetzt\.$/,
  /^(\d+) Einstellungen und ein Hintergrundbild werden übernommen\. Deine aktuellen Einstellungen werden dabei ersetzt\.$/,
  /^(\d+) Treffer$/,
  /^Neue Version (.+) verfügbar \(installiert: (.+)\)$/,
  /^Update (.+) heruntergeladen$/,
  /^Senden hat nicht geklappt: (.*) – bitte später nochmal versuchen\.$/,
  /^„(.+)“ war bisher „(.+)“ und wurde dort entfernt\.$/,
  /^Favorit: (.+) – Rechtsklick = entfernen$/,
  /^Inkora (.+) ist heruntergeladen \(installiert: (.+)\)\.$/,
  /^Blätter: (\d+) · Größe des Inhalts: (.+) %$/,
  /^Seitengröße: (.+) × (.+)$/,
  /^Blätter: (\d+) mit Übersicht · Größe des Inhalts: (.+) %$/,
  /^Stift gefunden, aber ohne Vibration \((.*)\)$/,
  /^Stift (\d+): Vibration gesendet$/,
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
    'New page (default: $1)',
    'New page: $1',
    'Radius $1 mm',
    'Heading $1',
    '$1 – drag: reorder · right-click: change, remove',
    "$1 attachment(s) added",
    "Width $1 – drag: reorder · right-click: remove",
    "I don’t understand the character “$1”",
    "Variable “$1” is missing above",
    "Cell $1 doesn’t exist with $2 variables",
    "Please enter $1 to $2 variables.",
    "$1 pages deleted – Ctrl+Z undoes it",
    "Could not insert “$1”: $2",
    "$1 page(s) inserted",
    "Could not open “$1”: $2",
    "$1 page(s) copied",
    "Inkora contains $1 components by other authors. They are under the following licenses:",
    "$1 settings will be applied. Your current settings will be replaced.",
    "$1 settings and a background image will be applied. Your current settings will be replaced.",
    "$1 results",
    "New version $1 available (installed: $2)",
    "Update $1 downloaded",
    "Sending didn’t work: $1 – please try again later.",
    "“$1” was previously “$2” and was removed there.",
    "Favorite: $1 – right-click = remove",
    "Inkora $1 has been downloaded (installed: $2).",
    'Sheets: $1 · Size of the content: $2 %',
    'Page size: $1 × $2',
    'Sheets: $1 including overview · Size of the content: $2 %',
    "Pen found, but without vibration ($1)",
    "Pen $1: vibration sent",
  ],
  keys: ['Ctrl', 'Shift', 'Del', 'Space', 'mouse wheel', 'Page$1'],
  paste: 'Paste',
};
let L = null; // aktive Sprache (null = Deutsch)

const SKIP = '.notr, .obj-layer, .tb, [contenteditable], .sb-outline';

/** Teil eines zusammengesetzten Textes (Platzhalter, Rest nach einem Präfix) – nur bekannte Texte */
const part = (x) => { const r = lookup(x.trim()); return r == null ? x : x.replace(x.trim(), r); };

/** Genauer Text, Regel (mit übersetzten Platzhaltern) oder Präfix/Suffix wie „Speichern fehlgeschlagen: …“ */
function lookup(t) {
  if (t.startsWith('✓ ')) { const r = lookup(t.slice(2)); return r && '✓ ' + r; } // ausgewählter Menüpunkt
  let r = Object.hasOwn(L.strings, t) ? L.strings[t] : null;
  if (r == null && t.length > 1000) return null; // so lang ist nur Text aus Dateien, an dem die Regeln minutenlang suchen könnten
  if (r == null) RULE_PATTERNS.some((re, i) => re.test(t) && L.rules[i] != null && ((r = t.replace(re, (...m) => L.rules[i].replace(/\$(\d)/g, (_, k) => part(m[k] ?? '')))), true));
  if (r == null) {
    const p = L.pre.find((k) => t.startsWith(k) && t.length > k.length);
    if (p) r = L.strings[p].trimEnd() + p.slice(p.trimEnd().length) + part(t.slice(p.length));
  }
  if (r == null) {
    const q = L.suf.find((k) => t.endsWith(k) && t.length > k.length);
    if (q) r = part(t.slice(0, -q.length)) + q.slice(0, q.length - q.trimStart().length) + L.strings[q].trimStart();
  }
  return r;
}

function tr(s) {
  const t = s.trim();
  if (!t || !/[A-Za-zÄÖÜäöüß]/.test(t)) return s;
  let r = lookup(t);
  if (r == null) { // kurze QuickInfo-Form („Stift“ aus „Stift (P)“) oder nur Tastenkürzel
    if (/^[\w+\-−↑↓ /=<>]+$/.test(t) && /\b(Strg|Umschalt|Entf|Leertaste|Bild[↑↓])\b|Bild[↑↓]/.test(t)) r = t;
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
  // Schlüssel mit Leerzeichen am Rand: auch ohne finden; als Präfix („Fehler: “) bzw. Suffix („ Zacken“) für zusammengesetzte Texte
  const strings = { ...L.strings }, keys = Object.keys(L.strings).filter((k) => k !== k.trim() && k.trim());
  for (const k of keys) strings[k.trim()] ??= L.strings[k].trim();
  const byLen = (a, b) => b.length - a.length;
  L = { ...L, strings, pre: keys.filter((k) => /\s$/.test(k)).sort(byLen), suf: keys.filter((k) => /^\s/.test(k)).sort(byLen) };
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

/** Zusätze im Export-Dateinamen in der App-Sprache (Deutsch: „Seite“, „flach“) */
export const fileWord = (k) => { const de = { Seite: 'Seite', Seiten: 'Seite', flach: 'flach' }[k], r = t('Dateiname: ' + k); return r === 'Dateiname: ' + k ? de : r; };

/** Für Stellen außerhalb des DOM (z. B. native Dialoge) */
export const t = (s) => (L ? s.replace(/^(\*?)(.+?)( – Inkora)?$/, (m, a, b, c = '') => a + tr(b) + c) : s);
