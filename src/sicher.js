// Prüft alles, was von außen kommt (Anmerkungen in PDFs, eingefügtes HTML, Einstellungsdateien), bevor Inkora es benutzt.
// Überall gilt: nur Bekanntes durchlassen. Was hier nicht steht, fällt weg – neue Felder und Formate also hier eintragen.
import { uid } from './util.js';
import { PATTERNS, CUSTOM_PATTERN } from './draw.js';

const words = (s) => new Set(s.split(' '));

/* ---------- Formatierter Text (HTML der Textfelder) ---------- */
const TAGS = words('a b big blockquote br caption center code col colgroup dd del div dl dt em font h1 h2 h3 h4 h5 h6 hr i img ins kbd li mark ol p pre s samp small span strike strong sub sup table tbody td tfoot th thead tr tt u ul var');
const MATH = words('math annotation menclose merror mfrac mi mmultiscripts mn mo mover mpadded mphantom mprescripts mroot mrow ms mspace msqrt mstyle msub msubsup msup mtable mtd mtext mtr munder munderover none semantics');
/** mitsamt Inhalt weg; andere unbekannte Elemente verschwinden, ihr Text bleibt */
const DROP = words('annotation-xml applet audio base canvas embed frame frameset iframe link malignmark meta mglyph noembed noframes noscript object param script style svg template title video xmp plaintext');
const ATTRS = words('align alt bgcolor border cellpadding cellspacing class color colspan dir face height href lang rowspan size span src start style title type valign value width');
const MATH_ATTRS = words('accent accentunder class columnalign columnlines columnspacing depth dir display displaystyle encoding fence form height largeop linebreak linethickness lspace mathbackground mathcolor mathsize mathvariant maxsize minsize movablelimits notation rowlines rowspacing rspace scriptlevel separator stretchy style symmetric voffset width xmlns');
const CLASS = /^(title|sub|line|bar|side|hint|warn|todo|done|temml-error|tml-[\w-]+|actuarial|circle-pad|ff-squash|longdiv-top|phasor-bottom|downstrike|upstrike|sout|mord|wbk-[\w-]+)$/;
const PROPS = /^(color|background(-.+)?|font(-.+)?|text(-.+)?|line-height|letter-spacing|word-.+|white-space(-.+)?|overflow-wrap|vertical-align|(min-|max-)?(width|height)|margin(-.+)?|padding(-.+)?|border(-.+)?|list-style(-.+)?|display|direction|unicode-bidi|tab-size|hyphens|caption-side|empty-cells|table-layout|float|clear|opacity|box-sizing|math-.+)$/;
const MATH_PROPS = /^(position|left|right|bottom|top|inset(-.+)?|justify-content|transform)$/;
const LOADS = /url\(|image\(|image-set|cross-fade|element\(|paint\(|src\(|expression|\\|[<>]/i; // könnte etwas nachladen
const DATA_IMAGE = /^data:image\/[a-z0-9.+-]+[;,]/i;

/** Dokument ohne Fenster: darin lädt nichts nach und läuft nichts */
export const inert = document.implementation.createHTMLDocument('');

function styleOk(el, math) {
  const bad = [...el.style].filter((k) => {
    const v = el.style.getPropertyValue(k);
    if (LOADS.test(v)) return true;
    if (PROPS.test(k)) return false;
    return !(math && MATH_PROPS.test(k) && (k !== 'position' || /^(relative|absolute)$/.test(v)) && (k !== 'transform' || /^scaleX\(-1\)$/.test(v)));
  });
  if (!bad.length && !LOADS.test(el.getAttribute('style'))) return true; // unverändert lassen: der Text bleibt so, wie der Browser ihn liest
  for (const k of bad) el.style.removeProperty(k);
  const css = el.style.cssText;
  if (css && !LOADS.test(css)) el.setAttribute('style', css); else el.removeAttribute('style');
  return false;
}

function attrOk(el, name, v, math) {
  if (!(math ? MATH_ATTRS : ATTRS).has(name)) return false;
  if (name === 'href') return /^(https?|mailto):/i.test(v);
  if (name === 'src') return DATA_IMAGE.test(v);
  return true;
}

/** Ein Durchgang; meldet, ob etwas entfernt wurde */
function filter(root) {
  let clean = true;
  const walk = root.ownerDocument.createTreeWalker(root, 128 | 64 | 8); // Kommentare, Verarbeitungsanweisungen
  const extra = [];
  while (walk.nextNode()) extra.push(walk.currentNode);
  for (const n of extra) { n.remove(); clean = false; }
  for (const el of [...root.querySelectorAll('*')]) {
    const name = el.localName, math = el.namespaceURI === 'http://www.w3.org/1998/Math/MathML', html = el.namespaceURI === 'http://www.w3.org/1999/xhtml';
    const inMath = !!el.parentNode?.closest?.('math');
    if (DROP.has(name) || (!math && !html) || (name === 'img' && !DATA_IMAGE.test(el.getAttribute('src') || ''))) { el.remove(); clean = false; continue; }
    // HTML innerhalb einer Formel und Formelteile außerhalb: nur der Text (dort lesen Browser denselben Text verschieden)
    if (math ? !MATH.has(name) || (name === 'math') === inMath : !TAGS.has(name) || inMath) { el.replaceWith(...el.childNodes); clean = false; continue; }
    for (const { name: k, value: v } of [...el.attributes]) {
      if (!attrOk(el, k, v, math)) { el.removeAttribute(k); clean = false; }
      else if (k === 'class') {
        const cls = v.split(/\s+/).filter(Boolean), keep = cls.filter((c) => CLASS.test(c));
        if (keep.length !== cls.length) { clean = false; if (keep.length) el.className = keep.join(' '); else el.removeAttribute(k); }
      } else if (k === 'style' && !styleOk(el, math)) clean = false;
    }
  }
  return clean;
}

/** HTML auf das beschränken, was ein Textfeld kann. Ergebnis darf in innerHTML. edit: aus dem Textfeld gelesen (Hilfszeichen der Schreibmarke weg) */
export function cleanRichText(html, { edit = false } = {}) {
  let s = String(html ?? '');
  if (edit) s = s.replace(/\u200b/g, ''); // vor dem Prüfen: danach darf am Text nichts mehr geändert werden
  if (!s.includes('<')) return s;
  // Noch einmal einlesen, bis nichts mehr wegfällt: erst dann steht fest, dass der Browser aus dem Text nur Erlaubtes macht
  for (let i = 0; i < 6; i++) {
    const box = inert.createElement('div');
    box.innerHTML = s;
    if (filter(box)) return s;
    s = box.innerHTML;
  }
  const box = inert.createElement('div');
  box.innerHTML = s;
  const text = inert.createElement('div');
  text.textContent = box.textContent;
  return text.innerHTML;
}

/** Nur der Text, ohne dass beim Einlesen etwas lädt oder läuft */
export function plainText(html) {
  const box = inert.createElement('div');
  box.innerHTML = (html || '').replace(/<\/(div|p|li|tr|h[1-6]|blockquote|pre)>/g, ' ');
  return box.textContent.replace(/\s+/g, ' ').trim();
}

/* ---------- Werte ---------- */
/** So weit darf eine Koordinate reichen (pt, rund 350 m): darüber wird nur noch gerechnet, bis der Computer steht */
const FAR = 1e6;
export const isNum = (v, lo = -FAR, hi = FAR) => typeof v === 'number' && v >= lo && v <= hi;
export const isColor = (v) => typeof v === 'string' && /^(#[0-9a-f]{3,8}|[a-z]{3,20}|(rgb|hsl)a?\([\d\s.,%/]{1,60}\))$/i.test(v);
export const isHex = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
export const isFont = (v) => typeof v === 'string' && /^[^<>{};\\()]{1,200}$/.test(v);
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const isId = (v) => typeof v === 'string' && /^[A-Za-z0-9][\w-]{0,63}$/.test(v);
const isBool = (v) => typeof v === 'boolean';
const isText = (v) => typeof v === 'string';
const orNull = (fn) => (v) => v === null || fn(v);
const isBox = (v) => isObj(v) && ['x', 'y', 'w', 'h'].every((k) => isNum(v[k]));
const isPoint = (p) => Array.isArray(p) && isNum(p[0]) && isNum(p[1]) && (p.length < 3 || p[2] == null || isNum(p[2], 0, 100));
const isPoints = (v) => Array.isArray(v) && v.length > 0 && v.every(isPoint);

const FIELDS = {
  id: isId, type: isText, z: (v) => Number.isInteger(v) && v >= 0 && v < 1e9, lockRatio: isBool,
  x: isNum, y: isNum, w: isNum, h: isNum, x1: isNum, y1: isNum, x2: isNum, y2: isNum,
  color: isColor, fill: orNull(isColor), fg: orNull(isColor), bg: orNull(isColor), border: orNull(isColor),
  width: (v) => isNum(v, 0, 1e5), opacity: (v) => isNum(v, 0, 1), fillOp: (v) => isNum(v, 0, 1), size: (v) => isNum(v, 0.1, 1e5), angle: (v) => isNum(v, -3600, 3600), scale: (v) => isNum(v, 0, 1e9),
  hl: isBool, pressure: isBool, straight: isBool, closed: isBool, arrow: isBool, dash: isBool, measure: isBool, auto: isBool, plain: isBool, bold: isBool,
  points: isPoints, rects: (v) => Array.isArray(v) && v.length > 0 && v.every(isBox),
  cut: (v) => Array.isArray(v) && v.every((c) => isObj(c) && isNum(c.r, 0, 1e5) && isPoints(c.pts) && (c.e === undefined || (typeof c.e === 'string' && c.e.length < 200) || isNum(c.e, 0, 1e15))),
  split: (v) => isObj(v) && isId(v.self) && Array.isArray(v.with) && v.with.every(isId) && isNum(v.ox) && isNum(v.oy),
  crop: (v) => isObj(v) && ['x', 'y'].every((k) => isNum(v[k], 0, 1)) && ['w', 'h'].every((k) => isNum(v[k], 1e-6, 1)),
  asset: isId, html: isText, text: isText, tex: isText, font: isFont, created: (v) => isText(v) && v.length < 60,
  style: (v) => /^(highlight|underline|strike|strikeout|strikethrough)$/.test(v), align: (v) => /^(left|center|right)$/.test(v), tag: isId,
};
/** Ohne diese Angaben lässt sich eine Anmerkung nicht zeichnen */
const NEEDS = {
  ink: ['points', 'width'], line: ['x1', 'y1', 'x2', 'y2', 'width'], rect: ['x', 'y', 'w', 'h', 'width'], ellipse: ['x', 'y', 'w', 'h', 'width'],
  text: ['x', 'y', 'w', 'html'], note: ['x', 'y'], stamp: ['x', 'y', 'w', 'h', 'text'], markup: ['rects'], label: ['x', 'y', 'w', 'h', 'text', 'size'], image: ['x', 'y', 'w', 'h', 'asset'],
};
const MAX_STACKS = 60; // jeder Stapel braucht eigene Zeichenflächen (stacks in draw.js)

/** Anmerkungen einer Seite aus einer Datei: Unbrauchbares und Unbekanntes weg, HTML bereinigt. hasAsset: gibt es dieses Bild? */
export function checkAnnots(list, hasAsset = () => true) {
  const out = [], ids = new Set();
  for (const a of Array.isArray(list) ? list : []) {
    if (!isObj(a) || !Object.hasOwn(NEEDS, a.type)) continue;
    const b = Object.fromEntries(Object.entries(a).filter(([k, v]) => Object.hasOwn(FIELDS, k) && FIELDS[k](v)));
    if (!NEEDS[a.type].every((k) => k in b) || (b.asset && !hasAsset(b.asset))) continue;
    if (!b.id || ids.has(b.id)) b.id = uid();
    ids.add(b.id);
    if ('html' in b) b.html = cleanRichText(b.html);
    if (b.cut) b.cut = b.cut.map(({ r, e, pts }) => ({ r, ...(e === undefined ? {} : { e }), pts }));
    out.push(b);
  }
  const zs = [...new Set(out.map((a) => a.z).filter((z) => z !== undefined))].sort((a, b) => a - b);
  if (zs.length > MAX_STACKS) { const at = new Map(zs.map((z, i) => [z, Math.min(i, MAX_STACKS - 1)])); for (const a of out) if (a.z !== undefined) a.z = at.get(a.z); }
  return out;
}

/** Bilder aus einer Datei: nur eingebettete, nichts aus dem Netz */
export const checkAssets = (o) => Object.fromEntries(Object.entries(isObj(o) ? o : {}).filter(([k, v]) => isId(k) && typeof v === 'string' && DATA_IMAGE.test(v)));

/** Seitenhintergrund: Name eines vorgefertigten oder eigener mit geprüften Werten; sonst leer */
export function checkPattern(p) {
  if (!isObj(p)) return Object.hasOwn(PATTERNS, p) ? p : 'blank';
  const out = { ...CUSTOM_PATTERN };
  if (isText(p.name) && p.name.length <= 200) out.name = p.name;
  if (['lines', 'grid', 'dots', 'blank'].includes(p.type)) out.type = p.type;
  for (const k of ['step', 'lw', 'margin', 'top', 'bottom']) if (isNum(p[k], 0, 1e4)) out[k] = p[k];
  for (const k of ['color', 'paper']) if (isColor(p[k])) out[k] = p[k];
  if (isColor(p.marginColor)) out.marginColor = p.marginColor;
  return out;
}

/** Angaben zu einer endlosen Seite; null, wenn etwas nicht stimmt */
export function checkEndless(e) {
  const size = (v) => isNum(v, 1);
  if (!isObj(e) || !size(e.w) || !size(e.h) || !Array.isArray(e.base) || e.base.length !== 2 || !e.base.every(size)) return null;
  const { x = 0, y = 0 } = e;
  return isNum(x) && isNum(y) ? { pattern: checkPattern(e.pattern), w: e.w, h: e.h, base: [...e.base], x, y } : null;
}

/* ---------- Einstellungen und Werkzeuge ---------- */
const keep = (ok) => (v) => (ok(v) ? v : undefined);
const orNone = (fn) => (v) => (v === null ? null : fn(v));
const listOf = (fn, { max = 500, empty = true } = {}) => (v) => {
  const out = Array.isArray(v) ? v.slice(0, max).map(fn).filter((x) => x !== undefined) : undefined;
  return out && (out.length || empty) ? out : undefined;
};
/** Name eines Knopfs, Reiters oder Werkzeugs; nichts, was jedes Objekt von sich aus kennt (constructor …) */
const isKey = (v) => typeof v === 'string' && /^[\w:|.-]{1,60}$/.test(v) && !(v in {});
const dictOf = (fn) => (v) => (isObj(v) ? Object.fromEntries(Object.entries(v).filter(([k]) => isKey(k)).map(([k, x]) => [k, fn(x)]).filter(([, x]) => x !== undefined)) : undefined);
const word = keep(isKey), short = keep((v) => isText(v) && v.length <= 2000), penWidth = keep((v) => isNum(v, 0.01, 1000));

const OPT_TOOLS = words('pen highlighter textmark polygon measure eraser line arrow rect ellipse note stamp fill text');
const OPTS = {
  color: isColor, width: (v) => isNum(v, 0.01, 1000), opacity: (v) => isNum(v, 0, 1), size: (v) => isNum(v, 1, 1000), scale: (v) => isNum(v, 1e-6, 1e9),
  snap: (v) => ['', 'underline', 'strike', 'highlight'].includes(v), mode: (v) => ['stroke', 'point'].includes(v), style: (v) => ['highlight', 'underline', 'strike'].includes(v),
  fill: isBool, plain: isBool, fit: isBool, text: (v) => isText(v) && v.length <= 500,
};
/** Optionen eines Werkzeugs: landen in jeder neuen Anmerkung, deshalb nur bekannte mit passendem Wert */
export const checkOpts = (o) => Object.fromEntries(Object.entries(isObj(o) ? o : {}).filter(([k, v]) => Object.hasOwn(OPTS, k) && OPTS[k](v)));
export const checkToolOpts = (all) => Object.fromEntries(Object.entries(isObj(all) ? all : {}).filter(([t, o]) => OPT_TOOLS.has(t) && isObj(o)).map(([t, o]) => [t, checkOpts(o)]));

const checkBar = (v) => {
  if (!isObj(v)) return undefined;
  const keys = listOf(word), out = { tabs: dictOf(keys)(v.tabs), sub: keys(v.sub) };
  for (const k of ['headL', 'head', 'bottomL', 'bottom']) { const l = keys(v[k]); if (l) out[k] = l; }
  return out.tabs && out.sub ? out : undefined;
};
const hex = keep(isHex), font = keep(isFont), flat = orNone(dictOf(keep((v) => isBool(v) || Number.isFinite(v) || (isText(v) && v.length <= 2000))));
const between = (lo, hi) => keep((v) => isNum(v, lo, hi));
/** Einstellungen, bei denen die Art des Werts (Zahl, Text, an/aus) als Prüfung nicht reicht */
const SETTINGS = {
  accent: hex, barBg: hex, barFg: hex, sideBg: hex, workBg: hex, panelBg: hex, guideColor: hex, textColor: keep(isColor),
  palette: listOf(hex, { max: 60, empty: false }), hlPalette: listOf(hex, { max: 60, empty: false }),
  stamps: listOf((s) => { const { text, color, plain } = checkOpts(s); return text ? { text, color: color || '#d32f2f', ...(plain ? { plain } : {}) } : undefined; }),
  favorites: listOf((f) => (isObj(f) && OPT_TOOLS.has(f.tool) && isObj(f.opts) ? { tool: f.tool, opts: checkOpts(f.opts) } : undefined), { max: 40 }),
  widths: orNone(dictOf(listOf(penWidth, { max: 60, empty: false }))),
  toolbarLayout: orNone(checkBar), ribbonTabOrder: orNone(listOf(word)), hiddenTools: listOf(word), presentTools: listOf(word),
  customFonts: listOf(font), uiFontFamily: font, textFont: font,
  hotkeys: dictOf(keep((v) => isText(v) && v.length <= 60)), cursors: dictOf(word),
  defaultPattern: (v) => (v === 'same' ? v : isObj(v) || Object.hasOwn(PATTERNS, v) ? checkPattern(v) : undefined),
  patterns: orNone(listOf((v) => (isObj(v) || Object.hasOwn(PATTERNS, v) ? checkPattern(v) : undefined), { empty: false })),
  lastHF: flat, lastWM: flat,
  barOpacity: between(0.05, 1), glassBlur: between(0, 60), bgOpacity: between(0, 1), bgBlur: between(0, 80), iconSize: between(10, 60), uiFont: between(8, 30), radius: between(0, 40), pageGap: between(0, 200),
  exportScale: between(1, 6), textSize: between(1, 400), textWidth: between(40, 5000), guideSpacing: between(0.5, 1000), recoveryMinutes: between(0.5, 600), autosaveSeconds: between(0.5, 3600),
};
/** Wert einer Einstellung aus einer Datei oder dem Speicher; undefined = unbrauchbar (dann gilt der Standard) */
export function checkSetting(key, v, def) {
  if (Object.hasOwn(SETTINGS, key)) return SETTINGS[key](v);
  if (typeof v !== typeof def || isObj(v) || Array.isArray(v)) return undefined;
  return typeof v === 'number' ? (Number.isFinite(v) ? v : undefined) : short(v) ?? (isBool(v) ? v : undefined);
}
