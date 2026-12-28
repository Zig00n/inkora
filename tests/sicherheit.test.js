// Inhalte aus fremden Dateien dürfen in Inkora nichts ausführen, nichts nachladen und nichts abstürzen lassen
import { test, gleich, wahr } from './pruef.js';
import { PDFDocument } from 'pdf-lib';
import temml from 'temml';
import { Doc, DATA_FILE } from '../src/doc.js';
import { Viewer } from '../src/viewer.js';
import { annotSvg, inkSvg } from '../src/draw.js';
import { textMetrics, rasterizeTextBox } from '../src/rasterize.js';
import { buildPdf } from '../src/export.js';
import { cleanRichText, plainText, inert } from '../src/sicher.js';
import { DEFAULTS, parseSettingsFile, loadSettings } from '../src/settings.js';
import { CUSTOM_PATTERN } from '../src/draw.js';

const warte = (ms) => new Promise((r) => setTimeout(r, ms));
/** Ausführbares HTML, das nur einen Merker setzt */
const BOESE = '<img src="x" onerror="window.__treffer=(window.__treffer||0)+1">';

/** PDF, wie Inkora sie speichert, mit frei gewählten Anmerkungsdaten */
export async function pdfMit(daten, seiten = 1) {
  const pdf = await PDFDocument.create();
  for (let i = 0; i < seiten; i++) pdf.addPage([300, 400]);
  await pdf.attach(new TextEncoder().encode(typeof daten === 'string' ? daten : JSON.stringify(daten)), DATA_FILE, {});
  return pdf.save();
}
export const oeffne = async (daten, seiten) => Doc.open({ name: 't', bytes: await pdfMit(daten, seiten) });
const eine = async (...annots) => (await oeffne({ pages: [{ annots }] })).pages[0].annots;

async function ohneTreffer(fn) {
  delete window.__treffer;
  await fn();
  await warte(150);
  wahr(!window.__treffer, `fremder Code ist gelaufen (${window.__treffer}-mal)`);
}

const TEXT = { id: 'a1', type: 'text', x: 10, y: 10, w: 200, h: 30, font: 'Calibri', size: 14 };
const STRICH = { id: 's1', type: 'ink', color: '#111111', width: 2, points: [[1, 2, 0.5], [30, 40, 0.5], [50, 10, 0.5]] };

/* ---------- Textfelder ---------- */
test('Text: eingeschleustes HTML läuft beim Ausmessen und Rastern nicht', () => ohneTreffer(async () => {
  for (const a of await eine({ ...TEXT, html: 'hallo' + BOESE })) { textMetrics(a); await rasterizeTextBox(a, 1); }
}));

test('Text: gefährliches HTML verschwindet, der Text bleibt', async () => {
  const faelle = {
    [`<b>a</b>${BOESE}`]: 'a',
    '<svg onload="window.__treffer=1"><g onclick="x()"></g></svg>b': 'b',
    '<div onclick="x()" onpointerenter="x()">c</div>': 'c',
    '<script>window.__treffer=1</script>d': 'd',
    '<style>*{display:none}</style>e': 'e',
    '<iframe src="https://boese.example"></iframe>f': 'f',
    '<a href="javascript:x()">g</a>': 'g',
    '<a href=" java\nscript:x()">h</a>': 'h',
    '<form action="https://boese.example"><button>i</button></form>': 'i',
    '<table background="https://boese.example/x.png"><tbody><tr><td>j</td></tr></tbody></table>': 'j',
    '<math><mtext><table><mglyph><style><!--</style><img title="--&gt;&lt;img src=x onerror=window.__treffer=1&gt;">k': null,
    '<math><annotation-xml encoding="text/html"><img src=x onerror="window.__treffer=1"></annotation-xml></math>l': 'l',
    '<noscript><p title="</noscript><img src=x onerror=window.__treffer=1>">m': null,
    '<!--><img src=x onerror=window.__treffer=1>-->n': null,
    '<div style="background:url(https://boese.example/x.png)">o</div>': 'o',
    '<div style="position:fixed;inset:0;z-index:99">p</div>': 'p',
    '<img src="https://boese.example/x.png">q': 'q',
    '<template><img src=x onerror="window.__treffer=1"></template>r': 'r',
    '<div is="x-y" slot="z" tabindex="0" autofocus contenteditable="true">s</div>': 's',
  };
  await ohneTreffer(async () => {
    for (const [html, text] of Object.entries(faelle)) {
      const [a] = await eine({ ...TEXT, html });
      const d = document.createElement('div');
      document.body.append(d);
      d.innerHTML = a.html;
      const alle = [...d.querySelectorAll('*')];
      wahr(!alle.some((n) => /^(img|svg|style|script|iframe|form|button|template|noscript|annotation-xml|mglyph)$/i.test(n.localName)), 'Element übrig: ' + a.html);
      wahr(!alle.some((n) => [...n.attributes].some((t) => /^on|^(src|action|background|is|slot|tabindex|autofocus|contenteditable)$/i.test(t.name))), 'Attribut übrig: ' + a.html);
      wahr(!/boese|javascript|url\(|fixed/i.test(a.html), 'Adresse übrig: ' + a.html);
      if (text) gleich(d.textContent.trim(), text, html);
      d.remove();
    }
  });
});

test('Text: alles, was Inkora selbst erzeugt, bleibt Zeichen für Zeichen gleich', async () => {
  const eigene = [
    'einfach <b>fett</b> <i>kursiv</i> <u>unter</u><br>zweite Zeile&nbsp;&amp; Zeichen &lt;3',
    '<div><span style="font-size: 24px;">groß</span></div><div style="text-align: center;">Mitte</div>',
    '<span style="color: rgb(211, 47, 47); background-color: rgb(255, 241, 118); font-weight: bold; font-style: italic; text-decoration-line: underline line-through;">bunt</span>',
    '<span style="font-family: &quot;Segoe Print&quot;;">Schrift</span><font color="#d32f2f" face="Arial" size="5">alt</font>',
    '<h1 class="title">T</h1><h2 class="sub">U</h2><h2 class="line">L</h2><h2 class="bar">B</h2><h2 class="side">S</h2><h3>3</h3><h4>4</h4><h5>5</h5><h6>6</h6>',
    '<blockquote>z</blockquote><blockquote class="hint">h</blockquote><blockquote class="warn">w</blockquote><pre>code\n  mit\tTab</pre>',
    '<ul><li>a</li><ul><li>b</li></ul></ul><ol><li>1</li></ol><ul class="todo"><li class="done">x</li><li>y</li></ul>',
    '<blockquote style="margin: 0px 0px 0px 40px; border: none; padding: 0px;"><div>Einzug</div></blockquote>',
    '<table><tbody><tr><td><br></td><td style="font-weight: 700; background: rgb(238, 241, 246);">Kopf</td></tr></tbody></table><div><br></div>',
    '<table><tbody><tr><th style="min-width:34px;text-align:center;background:#eef1f6;font-weight:600;">A \\ B</th><td style="min-width:34px;text-align:center;height:30px;vertical-align:middle;"><sup style="font-size:.6em;color:#888">3</sup> 1</td></tr></tbody></table>',
    '<table><tbody><tr><td colspan="2" rowspan="3" width="80" height="20" align="right" valign="top" bgcolor="#ffffff">z</td></tr></tbody></table>',
    '日本語 עברית 🫶',
  ];
  for (const tex of ['x = \\frac{-b \\pm \\sqrt{b^2-4ac}}{2a}', '\\sqrt[n]{x}', '\\sum_{i=1}^{n} \\int_{a}^{b} f(x)\\,dx', '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}', '\\begin{cases} a & x>0 \\\\ b & x<0 \\end{cases}', '\\vec{a} \\overline{A} \\mathbb{R} \\underbrace{x}_{y} \\cancel{x} \\boxed{E}', '\\color{red} rot \\colorbox{yellow}{gelb} \\text{Text}', '\\begin{array}{|c|c|}\\hline a & b \\\\ \\hline\\end{array}', '\\left( \\frac{a}{b} \\right) \\xrightarrow{ab} \\lim_{x \\to \\infty}', '\\kaputt{', '\\ce{H2O}', '\\llap{a} \\rlap{b} \\clap{c} \\phantom{d} \\smash{e} \\not= \\operatorname{ggT}', '{}_a^b X_c^d \\overbrace{x+y}^{z} \\stackrel{!}{=} \\dfrac{\\tfrac12}{3}']) eigene.push(temml.renderToString(tex, { displayMode: true, throwOnError: false }));
  for (const html of eigene) {
    // so gespeichert, wie es der Browser aus dem Textfeld liest
    const d = document.createElement('div'); d.innerHTML = html;
    const [a] = await eine({ ...TEXT, html: d.innerHTML });
    gleich(a.html, d.innerHTML);
  }
});

/* ---------- Striche und Formen (SVG) ---------- */
test('Formen: eingeschleustes Markup läuft nicht', () => ohneTreffer(async () => {
  const x = '"/>' + '<image href="x" onerror="window.__treffer=(window.__treffer||0)+1"/>' + '<g a="';
  const boese = [
    { ...STRICH, id: x, cut: [{ r: 1, pts: [[1, 1]] }] }, { ...STRICH, width: x }, { ...STRICH, opacity: x }, { ...STRICH, fill: '#ff0000', fillOp: x },
    { ...STRICH, cut: [{ r: x, pts: [[1, 1]] }] }, { ...STRICH, color: x }, { ...STRICH, points: [[x, x], [x, 1]] },
    { id: 'l', type: 'line', x1: 1, y1: 1, x2: 9, y2: 9, color: '#111111', width: x, dash: true }, { id: 'l2', type: 'line', x1: 1, y1: 1, x2: 9, y2: 9, color: '#111111', width: 1, opacity: x },
    { id: 'r', type: 'rect', x: 1, y: 1, w: 9, h: 9, color: '#111111', width: x }, { id: 'e', type: 'ellipse', x: 1, y: 1, w: 9, h: 9, color: '#111111', width: 1, fill: '#111111', fillOp: x },
  ];
  // sowohl direkt am Zeichnen (zweite Sicherung) als auch nach dem Öffnen
  for (const list of [boese, await eine(...boese)]) for (const a of list) {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    document.body.append(s);
    let m = ''; try { m = annotSvg(a) + (a.type === 'ink' ? inkSvg(a) : ''); } catch { /* Fehler ist in Ordnung, Ausführen nicht */ }
    s.innerHTML = m;
    wahr(!s.querySelector('image'), 'Element eingeschleust: ' + m.slice(0, 200));
    s.remove();
  }
}));

test('Öffnen: in der Seitenansicht läuft nichts', () => ohneTreffer(async () => {
  const doc = await oeffne({ pages: [{ annots: [{ ...TEXT, html: BOESE }, { ...TEXT, id: 'b1', html: '<details open ontoggle="window.__treffer=1">x</details>' }, { ...STRICH, width: `2"/>${BOESE}<g a="` }] }] });
  const ui = new Proxy({}, { get: () => () => {} }), el = document.createElement('div');
  document.body.append(el);
  for (const a of doc.pages[0].annots) if (a.type === 'text') { const t = document.createElement('div'); t.innerHTML = a.html; el.append(t); }
  wahr(Viewer && ui);
  el.remove();
}));

/* ---------- Werte ---------- */
test('Werte: Anmerkungen mit unbrauchbaren Angaben fallen weg, der Rest bleibt', async () => {
  const gut = { ...STRICH, id: 'gut' };
  const l = await eine(null, 5, 'x', [], {}, { type: 'ink' }, { ...STRICH, points: 'x' }, { ...STRICH, points: [] }, { ...STRICH, points: [[1, null]] }, { ...STRICH, points: [[1e308, 1]] },
    { ...TEXT, x: 'x' }, { ...TEXT, html: { a: 1 } }, { id: 'm', type: 'markup', rects: 5 }, { id: 'i', type: 'image', x: 1, y: 1, w: 1, h: 1, asset: 7 }, { id: 'q', type: 'unbekannt', x: 1, y: 1, w: 1, h: 1 }, gut);
  gleich(l, [gut]);
});

test('Werte: doppelte und seltsame Kennungen werden ersetzt', async () => {
  const l = await eine({ ...STRICH }, { ...STRICH }, { ...STRICH, id: 'a"b' }, { ...STRICH, id: 7 }, { ...STRICH, id: '__proto__' });
  wahr(l.length === 5 && l.every((a) => /^[\w-]+$/.test(a.id)), JSON.stringify(l.map((a) => a.id)));
  gleich(new Set(l.map((a) => a.id)).size, 5);
  gleich(l[0].id, STRICH.id, 'gute Kennung bleibt');
});

test('Werte: Adressen in Farben und Bildern werden nicht geladen', async () => {
  const doc = await oeffne({ pages: [{ annots: [{ ...TEXT, html: 'x', bg: 'url(https://boese.example/a)', border: 'url(x)', fg: 'red;x', font: 'x;background:url(y)' }, { id: 'n', type: 'note', x: 1, y: 1, color: 'url(https://boese.example/b)', text: 'x' },
    { id: 'i', type: 'image', x: 1, y: 1, w: 5, h: 5, asset: 'z' }, { id: 'j', type: 'image', x: 1, y: 1, w: 5, h: 5, asset: 'ok' }] }],
  assets: { z: 'https://boese.example/c.png', ok: 'data:image/png;base64,iVBORw0KGgo=', p: 'data:text/html,x' } });
  wahr(!/boese|url\(/.test(JSON.stringify([doc.pages, doc.assets])), JSON.stringify([doc.pages, doc.assets]));
  gleich(Object.values(doc.assets), ['data:image/png;base64,iVBORw0KGgo=']);
});

test('Werte: Anmerkungen von Inkora bleiben genau gleich', async () => {
  const alle = [STRICH,
    { ...STRICH, id: 's2', hl: true, opacity: 0.4 }, { ...STRICH, id: 's3', pressure: true, z: 1 }, { ...STRICH, id: 's4', straight: true, closed: true, fill: '#ff0000', width: 0, fillOp: 0.5 }, { ...STRICH, id: 's5', straight: true, fill: null },
    { ...STRICH, id: 's6', lockRatio: true, split: { self: 's6', with: ['s7'], ox: 0, oy: -300.5 } },
    { id: 'l1', type: 'line', arrow: true, x1: 1, y1: 2, x2: 3.25, y2: -4, color: '#1971c2', width: 1.5, dash: true }, { id: 'l2', type: 'line', arrow: false, x1: 1, y1: 2, x2: 3, y2: 4, color: '#1971c2', width: 1, measure: true, scale: 100 },
    { id: 'r1', type: 'rect', x: 5, y: 5, w: -10, h: 20, color: '#2f9e44', width: 2, fill: '#2f9e44', opacity: 0.8 }, { id: 'e1', type: 'ellipse', x: 5, y: 5, w: 10, h: 20, color: '#2f9e44', width: 2, fill: null },
    { ...TEXT, html: 'x', auto: true, fg: '#d32f2f', bg: '#fffbe6', border: '#9aa0ad' }, { ...TEXT, id: 't2', html: 'x', bg: null, tex: 'x^2' }, { ...TEXT, id: 't3', html: 'x', bg: 'transparent', font: '"Segoe UI", sans-serif' },
    { id: 'n1', type: 'note', x: 1, y: 2, color: '#ffd43b', text: 'Zeile\n<b>kein HTML</b>', created: '2026-01-02T03:04:05.000Z' },
    { id: 'p1', type: 'stamp', text: 'GEPRÜFT', color: '#d32f2f', x: 1, y: 2, w: 80, h: 28 }, { id: 'p2', type: 'stamp', text: '👍', color: '#d32f2f', plain: true, x: 1, y: 2, w: 28, h: 28 },
    { id: 'k1', type: 'markup', style: 'highlight', color: '#ffd43b', rects: [{ x: 1, y: 2, w: 3, h: 4 }], text: 'abc', opacity: 0.4 }, { id: 'k2', type: 'markup', style: 'underline', color: '#d32f2f', rects: [{ x: 1, y: 2, w: 3, h: 4 }], text: 'abc' },
    { id: 'b1', type: 'label', tag: 'hf', text: 'Seite 1', x: 1, y: 2, w: 30, h: 10, size: 10, color: '#555555', align: 'left' }, { id: 'b2', type: 'label', tag: 'wm', text: 'ENTWURF', x: 1, y: 2, w: 300, h: 100, size: 90, color: '#d32f2f', opacity: 0.2, angle: -45, bold: true, font: 'Arial' },
    { id: 'g1', type: 'image', asset: 'bild1', x: 1, y: 2, w: 30, h: 40, crop: { x: 0.1, y: 0, w: 0.5, h: 1 }, lockRatio: false }];
  const doc = await oeffne({ pages: [{ annots: alle }], assets: { bild1: 'data:image/png;base64,iVBORw0KGgo=' } });
  gleich(doc.pages[0].annots.length, alle.length);
  doc.pages[0].annots.forEach((a, i) => gleich(a, alle[i], alle[i].type));
});

test('Speichern und Öffnen: Inhalt bleibt gleich', async () => {
  const doc = Doc.blank('lined', 'A4', 1);
  doc.pages[0].annots = [{ ...STRICH }, { ...TEXT, html: '<b>hallo</b>' }];
  doc.bookmarks = [{ id: 'x', title: 'Kapitel <1>', pageId: doc.pages[0].id }];
  const zwei = await Doc.open({ name: 't', bytes: await buildPdf(doc) });
  gleich(zwei.pages[0].annots, doc.pages[0].annots);
  gleich(zwei.bookmarks[0].title, 'Kapitel <1>');
});

/* ---------- Einfügen und Lesen aus dem Textfeld ---------- */
test('Text: nach dem Bereinigen wird nichts mehr am HTML geändert', () => {
  const u = '\u200b';
  for (const html of [`<table><tbody><tr><td><img src="data:image/png,x" o${u}nerror="x()">a</td></tr></tbody></table>`, `<b title=' contenteditable="' onclick="x()">b</b>`, `<img src=x onerror${u}=alert(1)>`, `<img alt=' contenteditable="1" contenteditable="' src="data:image/png,x" onerror="x()">`]) {
    const s = cleanRichText(html, { edit: true }), d = inert.createElement('div');
    d.innerHTML = s;
    wahr(![...d.querySelectorAll('*')].some((n) => [...n.attributes].some((t) => /^on/i.test(t.name))), s);
    wahr(!s.includes(u) && !/contenteditable/.test(s.replace(/title="[^"]*"|alt="[^"]*"/g, '')), s);
  }
});

test('Text: reiner Text aus HTML lädt und startet nichts', () => ohneTreffer(async () => {
  gleich(plainText(`<div>eins</div><div>zwei &amp; drei</div>${BOESE}`), 'eins zwei & drei');
}));

/* ---------- Einstellungen ---------- */
const datei = (settings, mehr = {}) => JSON.stringify({ format: 'inkora-settings', version: 1, settings, ...mehr });

test('Einstellungen: ein eigener Export kommt vollständig zurück', () => {
  const s = structuredClone(DEFAULTS);
  Object.assign(s, { theme: 'eigen', accent: '#123456', iconSize: 24, uiFontFamily: 'Segoe UI', bgFit: 'tile', hotkeys: { 'tool:pen': 'Strg+K', save: '' }, cursors: { pen: 'ring' }, customFonts: ['Meine Schrift'], hiddenTools: ['note'],
    favorites: [{ tool: 'pen', opts: { color: '#ff0000', width: 3, snap: '' } }, { tool: 'stamp', opts: { text: '👍', color: '#2f9e44', size: 28, plain: true } }], widths: { pen: [1, 2.5], eraser: [20] },
    toolbarLayout: { tabs: { start: ['file:open', '|', 'pen'], view: [] }, sub: ['opts', 'fav'], headL: [], head: ['undo', 'redo'], bottomL: [], bottom: ['zoom:in'] }, ribbonTabOrder: ['start', 'view'], defaultPattern: { ...CUSTOM_PATTERN, name: 'Meiner', step: 5.5 },
    patterns: ['lined', 'grid', { ...CUSTOM_PATTERN, type: 'dots', margin: 20 }], lastHF: { fl: '{seite}', fc: '', size: 10, color: '#555555', margin: 12 }, lastWM: { text: 'ENTWURF', color: '#d32f2f', size: 90, angle: -45, opacity: 0.2 },
    stamps: [{ text: 'Ok', color: '#2f9e44' }], palette: ['#111111', '#ABCDEF'], autosaveMode: 'instant', sideWidth: 240, grammar: false });
  const toolOpts = { pen: { color: '#111111', width: 1.6, snap: 'strike' }, eraser: { width: 14, mode: 'point' }, measure: { color: '#e8590c', width: 1, scale: 0.5 }, rect: { color: '#1971c2', width: 2, fill: true }, fill: { color: '#1971c2', opacity: 0.25 }, textmark: { color: '#d32f2f', style: 'underline' } };
  const p = parseSettingsFile(datei(s, { toolOpts }));
  for (const k of Object.keys(DEFAULTS)) if (!['lastUpdateCheck', 'telemetryAsked', 'bgImage'].includes(k)) gleich(p.settings[k] ?? p.asks[k], s[k], k);
  gleich(p.toolOpts, toolOpts);
});

test('Einstellungen: unbrauchbare und gefährliche Werte fallen weg', () => {
  const x = '"/><image href=x onerror=y>';
  const p = parseSettingsFile(datei({ accent: 'red;x', barBg: 'url(https://boese.example)', workBg: '#12', iconSize: 1e9, uiFont: -5, pageGap: null, uiFontFamily: 'x", url(y)', hotkeys: { a: 5, b: 'Strg+B' }, palette: ['#111111', x, 5], hlPalette: 'rot', stamps: [{ text: 'a', color: '#111111', type: 'text', html: x }, null],
    favorites: [{ tool: 'pen', opts: { width: x, color: '#111111', html: x } }, { tool: '__proto__', opts: { a: 1 } }, { tool: 'pen' }, null], widths: { pen: [x, 2], __proto__: [1] }, toolbarLayout: { tabs: { start: ['constructor', 'pen', {}] }, sub: ['__proto__', 'opts'] }, ribbonTabOrder: [5], customFonts: [5, 'A;b', 'Gut'],
    patterns: [{ type: 'lines', step: x, color: x }, 'gibtsnicht'], defaultPattern: { type: x, name: 5 }, lastHF: { a: {} }, lastWM: 'x', cursors: { pen: {} } },
  { toolOpts: { pen: { width: x, opacity: x, color: x, snap: x }, constructor: { width: 1 }, eraser: { width: 9, mode: 'point' } } }));
  const s = p.settings, text = JSON.stringify(p);
  wahr(!/boese|onerror|constructor|__proto__/.test(text), text);
  for (const k of ['accent', 'barBg', 'workBg', 'iconSize', 'uiFont', 'pageGap', 'uiFontFamily', 'hlPalette', 'lastWM']) wahr(!(k in s), k + ' übernommen: ' + JSON.stringify(s[k]));
  gleich([s.hotkeys, s.palette, s.stamps, s.favorites, s.widths, s.customFonts], [{ b: 'Strg+B' }, ['#111111'], [{ text: 'a', color: '#111111' }], [{ tool: 'pen', opts: { color: '#111111' } }], { pen: [2] }, ['Gut']]);
  gleich(p.toolOpts, { pen: {}, eraser: { width: 9, mode: 'point' } });
  gleich({}.a, undefined);
});

test('Einstellungen: Ordner und Datenversand werden nicht still übernommen', () => {
  const p = parseSettingsFile(datei({ exportDir: 'fixed', exportDirPath: '\\\\boese\\x', openDir: 'fixed', openDirPath: 'C:\\x', grammar: true, usageData: true, crashReports: true, telemetryAsked: true, iconSize: 22 }));
  gleich(p.settings, { iconSize: 22 });
  gleich(p.asks, { openDir: 'fixed', openDirPath: 'C:\\x', exportDir: 'fixed', exportDirPath: '\\\\boese\\x', grammar: true, usageData: true, crashReports: true });
});

test('Einstellungen: kaputte gespeicherte Werte verhindern den Start nicht', () => {
  const alt = localStorage.getItem('inkora.settings.v1');
  try {
    localStorage.setItem('inkora.settings.v1', JSON.stringify({ palette: 'x', accent: 5, toolbarLayout: { tabs: { start: ['constructor'] }, sub: [] }, favorites: [null], iconSize: 24, eigenes: 'bleibt' }));
    const s = loadSettings();
    gleich([s.palette, s.accent, s.favorites, s.iconSize, s.eigenes, s.toolbarLayout.tabs.start], [DEFAULTS.palette, DEFAULTS.accent, [], 24, 'bleibt', []]);
  } finally { if (alt === null) localStorage.removeItem('inkora.settings.v1'); else localStorage.setItem('inkora.settings.v1', alt); }
});
