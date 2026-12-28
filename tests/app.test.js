// Dieselben Angriffe in der laufenden App (in einem Rahmen auf dieser Seite)
import { test, gleich, wahr } from './pruef.js';
import { pdfMit } from './sicherheit.test.js';

const warte = (ms) => new Promise((r) => setTimeout(r, ms));
let rahmen = null;
/** Läuft einmal für alle Tests; Abfragen (Datenschutz …) werden nur ausgeblendet, nie beantwortet */
async function app() {
  if (rahmen) return rahmen.contentWindow.inkora;
  rahmen = document.createElement('iframe');
  rahmen.style.cssText = 'width:1200px;height:800px;border:1px solid #ccc';
  rahmen.src = '/index.html';
  document.body.append(rahmen);
  for (let i = 0; i < 100 && !rahmen.contentWindow.inkora?.laser; i++) await warte(100);
  await warte(500);
  const w = rahmen.contentWindow;
  w.document.head.append(Object.assign(w.document.createElement('style'), { textContent: '#modal-root,.modal-root,.modal-back,.overlay{display:none!important}' }));
  return w.inkora;
}
const oeffne = async (daten, seiten = 1) => { const a = await app(); await a.openFile({ name: 'test' + Math.random() + '.pdf', path: null, bytes: await pdfMit(daten, seiten) }); await warte(400); return a; };
async function ohneTreffer(fn) {
  const a = await app(), w = rahmen.contentWindow;
  delete w.__treffer;
  await fn(a, w);
  await warte(200);
  wahr(!w.__treffer, `fremder Code ist gelaufen (${w.__treffer}-mal)`);
}
const BOESE = '<img src="x" onerror="window.__treffer=(window.__treffer||0)+1">';
const TEXT = { id: 'a1', type: 'text', x: 20, y: 20, w: 200, h: 30, font: 'Calibri', size: 14 };

test('App: präparierte PDF öffnen, Anmerkungsliste und Suche', () => ohneTreffer(async (_, w) => {
  const a = await oeffne({ pages: [{ annots: [{ ...TEXT, html: 'Hallo' + BOESE }, { id: `x"/>${BOESE}`, type: 'ink', color: '#111111', width: `1"/>${BOESE}`, points: [[1, 1, 1], [50, 50, 1]] }] }] });
  a.sidebar.show('annots'); await warte(100);
  a.sidebar.focusSearch(); a.sidebar.searchInput.value = 'Hallo'; await a.sidebar.search(); await warte(100);
  wahr(w.document.querySelector('.tb')?.textContent === 'Hallo', 'Textfeld fehlt');
}));

const zwischenablage = (w, daten) => { const d = new w.DataTransfer(); for (const [k, v] of Object.entries(daten)) d.setData(k, v); return d; };
async function schreiben() {
  const a = await oeffne({ pages: [{ annots: [{ ...TEXT, html: 'Text' }] }] }), p = a.doc.pages[0];
  a.text.edit(a.viewer, p.id, p.annots[0].id);
  return { a, el: a.text.el(), annot: () => a.doc.pages[0].annots[0] };
}
const TABELLE = `<!--StartFragment--><style>td{color:red}</style><table onclick="x()"><tbody><tr><td style="font-weight:bold" o\u200bnclick="x()">eins</td><td>${BOESE}zwei</td></tr></tbody></table>`;

test('App: präparierte Tabelle einfügen', () => ohneTreffer(async (_, w) => {
  const { a, el, annot } = await schreiben();
  const e = new w.ClipboardEvent('paste', { clipboardData: zwischenablage(w, { 'text/html': TABELLE, 'text/plain': 'eins\tzwei' }), bubbles: true, cancelable: true });
  el.dispatchEvent(e);
  await warte(100);
  wahr(el.querySelectorAll('td').length === 2, 'Tabelle fehlt: ' + el.innerHTML);
  a.text.finish();
  wahr(!/onerror|onclick|<img|style>/.test(annot().html), annot().html);
}));

test('App: Text und Tabellen ins Textfeld ziehen', () => ohneTreffer(async (_, w) => {
  const { a, el, annot } = await schreiben();
  const r = el.getBoundingClientRect();
  const e = new w.DragEvent('drop', { dataTransfer: zwischenablage(w, { 'text/html': TABELLE, 'text/plain': 'eins' }), clientX: r.left + 10, clientY: r.top + 10, bubbles: true, cancelable: true });
  el.dispatchEvent(e);
  wahr(e.defaultPrevented, 'der Browser fügt selbst ein');
  await warte(100);
  a.text.finish();
  wahr(/<td/.test(annot().html) && !/onerror|onclick|<img|style>/.test(annot().html), annot().html);
}));

test('App: gezogene Links öffnen keine fremde Seite', async () => {
  const a = await app(), w = rahmen.contentWindow;
  for (const typ of ['dragover', 'drop']) {
    const e = new w.DragEvent(typ, { dataTransfer: zwischenablage(w, { 'text/uri-list': 'https://boese.example/', 'text/plain': 'https://boese.example/' }), bubbles: true, cancelable: true });
    a.workspace.dispatchEvent(e);
    wahr(e.defaultPrevented, typ);
  }
});

test('App: Textfeld wie gewohnt bearbeiten', async () => {
  const { a, el, annot } = await schreiben();
  const w = rahmen.contentWindow;
  const alles = () => { const r = w.document.createRange(); r.selectNodeContents(el); a.text.savedRange = r; };
  alles(); a.text.exec('bold');
  alles(); a.text.setFontSize(24);
  const r = w.document.createRange(); r.selectNodeContents(el); r.collapse(false); a.text.savedRange = r;
  a.text.insertTable(2, 2);
  a.text.finish();
  wahr(/font-weight: ?bold|<b>/.test(annot().html) && /24px/.test(annot().html) && /<table>/.test(annot().html), annot().html);
  a.undo(); gleich(annot().html, 'Text'); a.redo();
});

test('App: geschützte PDF ansehen, klarer Hinweis statt kaputter Datei', async () => {
  const a = await app(), w = rahmen.contentWindow, root = w.document.getElementById('toast-root'), HINWEIS = /geschützt.*nicht speichern/;
  root.replaceChildren();
  await a.openFile({ name: 'geschuetzt.pdf', path: null, bytes: new Uint8Array(await (await fetch(new URL('./geschuetzt.pdf', import.meta.url))).arrayBuffer()) });
  gleich([a.doc.name, root.children.length], ['geschuetzt.pdf', 1]);
  wahr(HINWEIS.test(root.textContent), 'beim Öffnen: ' + root.textContent);
  a.doc.markDirty(true);
  for (const flach of [false, true]) {
    root.replaceChildren();
    gleich(await a.save(a.doc, false, flach), false);
    wahr(HINWEIS.test(root.textContent) && !/fehlgeschlagen/.test(root.textContent), 'beim Speichern: ' + root.textContent);
  }
  a.doc.markDirty(false);
});

export const rahmenZu = () => { rahmen?.remove(); rahmen = null; };
