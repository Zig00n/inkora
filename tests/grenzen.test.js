// Obergrenzen für absichtlich kaputte Dateien, vertauschte Bilder und was an Sentry geht
import { PDFDocument, PDFName } from 'pdf-lib';
import * as D from '../src/doc.js';
import * as T from '../src/telemetry.js';
import * as I from '../src/i18n.js';
import * as F from '../src/features.js';
import { buildPdf, renderFullPage } from '../src/export.js';
import { inkPolys, bakeCut, patternShapes } from '../src/draw.js';
import { tilesFor, fittedPage } from '../src/endless.js';
import { test, gleich, wahr } from './pruef.js';

const { Doc } = D, warte = (ms) => new Promise((r) => setTimeout(r, ms));
const oeffne = (bytes, opts) => Doc.open({ name: 'test.pdf', bytes: new Uint8Array(bytes) }, opts);
const dauer = (fn) => { const t = performance.now(); fn(); return performance.now() - t; };
/** Mit kleineren Grenzen, damit der Test schnell ist */
async function mitGrenzen(o, fn) { const L = D.LIMITS || {}, alt = { ...L }; Object.assign(L, o); try { return await fn(); } finally { Object.assign(L, alt); } }
/** Fehlermeldung, 'ok' oder 'hängt' */
const ausgang = (p, ms = 4000) => Promise.race([p.then((d) => { d?.destroy?.(); return 'ok'; }, (e) => e.message), warte(ms).then(() => 'hängt')]);
/** PDF aus fertigen Objekten (Nr. 1 = Katalog) */
function roh(objs) {
  let s = '%PDF-1.5\n';
  const at = objs.map((o, i) => { const p = s.length; s += `${i + 1} 0 obj\n${o}\nendobj\n`; return p; }), x = s.length;
  s += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((p) => String(p).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<</Size ${objs.length + 1}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF\n`;
  return new TextEncoder().encode(s);
}

test('Grenzen: Seitenbaum, der sich selbst vervielfacht', () => mitGrenzen({ pages: 5000 }, async () => {
  const ebenen = 5, objs = ['<</Type/Catalog/Pages 2 0 R>>'];
  for (let i = 0; i < ebenen; i++) objs.push(`<</Type/Pages${i ? `/Parent ${i + 1} 0 R` : ''}/Count ${10 ** (ebenen - i)}/Kids[${`${i + 3} 0 R `.repeat(10)}]>>`);
  objs.push(`<</Type/Page/Parent ${ebenen + 1} 0 R/MediaBox[0 0 10 10]>>`);
  wahr(/zu viele Seiten/.test(await ausgang(oeffne(roh(objs)), 20000)), 'geöffnet: ' + await ausgang(oeffne(roh(objs)), 20000));
}));

const EBENEN_BOMBE = (voll = false) => roh([`<</Type/Catalog/Pages 2 0 R/OCProperties<</OCGs[5 0 R]/D<</Order 4 0 R>>>>>>`, '<</Type/Pages/Count 1/Kids[3 0 R]>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 10 10]>>', `[(x) ${'4 0 R '.repeat(40)}${voll ? '5 0 R '.repeat(40) : ''}]`, '<</Type/OCG/Name(E)>>']);
test('Grenzen: Ebenenliste ohne Ende bricht von selbst ab', () => mitGrenzen({ layerTime: 800 }, async () => {
  const r = await ausgang(oeffne(EBENEN_BOMBE()));
  wahr(/beschädigt/.test(r), r);
}));
test('Grenzen: Ebenenliste, die den Speicher füllt', async () => { // mit der echten Zeitgrenze
  const r = await ausgang(oeffne(EBENEN_BOMBE(true)), 8000);
  wahr(/beschädigt/.test(r), r);
});
test('Grenzen: Abbrechen beendet das Öffnen wirklich', async () => {
  const c = new AbortController();
  setTimeout(() => c.abort(), 500);
  const r = await ausgang(oeffne(EBENEN_BOMBE(), { signal: c.signal }));
  wahr(/abgebrochen/i.test(r), r);
});

async function mitAnhaengen(n, bytes) {
  const d = await PDFDocument.create(); d.addPage([100, 100]);
  for (let i = 0; i < n; i++) await d.attach(new Uint8Array(bytes), `datei${i}.txt`);
  return d.save();
}
test('Grenzen: zu viele oder zu große Anhänge', async () => {
  const pdf = await mitAnhaengen(6, 1000);
  for (const g of [{ attachments: 5 }, { attachmentBytes: 5000 }]) await mitGrenzen(g, async () => { const r = await ausgang(oeffne(pdf)); wahr(/Anhänge/.test(r), JSON.stringify(g) + ': ' + r); });
  gleich((await oeffne(pdf)).attachments.length, 6);
});

test('Anhänge: Namen ohne versteckte Zeichen, Programme werden erkannt', async () => {
  const d = await PDFDocument.create(); d.addPage([100, 100]);
  await d.attach(new Uint8Array([1]), 'Rechnung\u202Efdp.exe'); await d.attach(new Uint8Array([1]), 'Zeile\n\u200Bzwei\u0007.txt');
  gleich((await oeffne(await d.save())).attachments.map((a) => a.name).sort(), ['Rechnungfdp.exe', 'Zeilezwei.txt']);
  gleich(['a.exe', 'A.LNK', 'x.pdf.js', 'x.command', 'x.pdf', 'exe', 'bild.png', 'x.docx', 'x.docm', 'a.exe. '].map((n) => !!F.isRisky?.(n)), [true, true, true, true, false, false, false, false, true, true]);
});

test('Grenzen: riesige Koordinaten halten die App nicht an', () => {
  const punkte = [[0, 0, 0.5], [1e6, 0, 0.6], [0, 1e6, 0.5], [1e6, 1e6, 0.7]];
  let n = 0;
  const t1 = dauer(() => { for (let i = 0; i < 20; i++) n = Math.max(n, inkPolys(punkte, 3).reduce((s, p) => s + p.length, 0)); });
  wahr(n < 3e5 && t1 < 2000, `${n} Punkte in ${Math.round(t1)} ms`);
  const t2 = dauer(() => bakeCut({ type: 'ink', width: 0.1, points: [[0, 0], [3e5, 0]], cut: [{ r: 500, pts: [[-10, 0], [3e5 + 10, 0]] }] }));
  wahr(t2 < 400, `Radierspur: ${Math.round(t2)} ms`);
});
test('Stiftstriche behalten ihre Form', () => { // normale Größen: so fein wie bisher
  const p = inkPolys([[10, 10, 0.5], [60, 40, 0.8], [110, 10, 0.5], [160, 40, 0.6]], 4);
  wahr(p.reduce((s, q) => s + q.length, 0) > 250, 'gröber als vorher');
});
test('Grenzen: Punktraster und Blätter auf riesigen Seiten', () => {
  const { dots } = patternShapes('dots', 30000, 30000, { endless: true });
  wahr(dots.length < 2.1e6, dots.length + ' Punkte');
  gleich(patternShapes('dots', 595, 842, { endless: true }).dots.length > 2000, true);
  const linien = Array.from({ length: 300 }, (_, i) => ({ id: 'l' + i, type: 'line', color: '#000000', width: 1, x1: i, y1: 0, x2: 1e6, y2: 1e6 - i }));
  const page = fittedPage({ ...Doc.blankPage('blank', 595, 842, true), x: 0, y: 0, annots: linien });
  const t = dauer(() => tilesFor(page, D.PAPER.A4));
  wahr(t < 1500, `Aufteilen: ${Math.round(t)} ms`);
});

test('Übersetzung: sehr lange Texte aus Dateien halten die App nicht an', () => {
  I.initI18n('en');
  try {
    const t = dauer(() => I.t('„' + '“ war bisher „'.repeat(20000)));
    wahr(t < 300, Math.round(t) + ' ms');
    gleich(I.t('Speichern fehlgeschlagen: x'), 'Saving failed: x');
  } finally { I.initI18n('de'); }
});

/* ---------- Vertauschte Bilder ---------- */
const farbe = (f) => { const c = document.createElement('canvas'); c.width = c.height = 20; const g = c.getContext('2d'); g.fillStyle = f; g.fillRect(0, 0, 20, 20); return c.toDataURL(); };
const mitBild = (f) => { const d = Doc.blank('blank', 'A4', 1); d.assets = { b1: farbe(f) }; d.pages[0].annots = [{ id: 'i1', type: 'image', asset: 'b1', x: 0, y: 0, w: 100, h: 100 }]; return d; };
const punkt = async (d, i) => [...(await renderFullPage(d, d.pages[i], 1)).getContext('2d').getImageData(50, 50, 1, 1).data].slice(0, 3);
test('Bilder: gleiche Nummer in zwei Dokumenten, jedes behält seins', async () => {
  const rot = mitBild('#ff0000'), blau = mitBild('#0000ff');
  gleich([await punkt(rot, 0), await punkt(blau, 0), await punkt(rot, 0)], [[255, 0, 0], [0, 0, 255], [255, 0, 0]]);
  rot.assets.b1 = farbe('#00ff00');
  gleich(await punkt(rot, 0), [0, 255, 0]);
});
test('Bilder: eingefügte PDF ersetzt keine vorhandenen Bilder', async () => {
  const rot = mitBild('#ff0000'), vorher = rot.assets.b1;
  rot.pages.push(...await rot.addPdf(new Uint8Array(await buildPdf(mitBild('#0000ff')))));
  gleich(rot.assets.b1 === vorher, true);
  gleich([await punkt(rot, 0), await punkt(rot, 1)], [[255, 0, 0], [0, 0, 255]]);
  gleich(await punkt(await oeffne(await buildPdf(rot)), 1), [0, 0, 255]);
});

/* ---------- Sentry (der Versand ist eine Attrappe, es geht nichts ins Netz) ---------- */
test('Sentry: Fehlerberichte und Feedback ohne Namen, Pfade und Klicks auf Dokumente', async () => {
  const post = [], text = () => post.map((e) => JSON.stringify(e)).join('\n');
  await T.loadSentry({ transport: () => ({ send: async (e) => { post.push(e); return {}; }, flush: async () => true }) });
  await T.applyTelemetry({ crashReports: true, usageData: false });
  const S = await import('@sentry/browser'), b = document.createElement('button');
  Object.assign(b, { title: 'C:\\Users\\Geheim\\Akte Geheim.pdf', textContent: 'Tab', className: 'tab' }); b.setAttribute('aria-label', 'Lesezeichen Geheim');
  document.body.append(b); b.click(); await warte(1200); b.click(); b.remove();
  S.captureException(new Error('Lesen von \\\\server\\Geheim\\Akte.pdf und C:\\Users\\Geheim\\Akte.pdf ging nicht'));
  await warte(200);
  wahr(/ging nicht/.test(text()) && /ui\.click/.test(text()), 'Bericht fehlt: ' + text().slice(0, 200));
  wahr(!/Geheim/.test(text()), 'im Bericht: ' + text().match(/.{60}Geheim.{20}/)?.[0]);
  post.length = 0;
  await T.applyTelemetry({ crashReports: false, usageData: false });
  await T.sendFeedback('Bitte mehr Farben', 'ich@example.org');
  const f = post.flatMap((e) => e[1]).map((i) => i[1]).find((e) => e.type === 'feedback');
  gleich([f.contexts.feedback.message, f.contexts.feedback.contact_email], ['Bitte mehr Farben', 'ich@example.org']);
  wahr(!f.breadcrumbs && !/Geheim|ui\.click/.test(text()), 'im Feedback: ' + JSON.stringify(f.breadcrumbs)?.slice(0, 200));
  post.length = 0;
  S.captureException(new Error('nach dem Abschalten'));
  await warte(200);
  gleich(post.length, 0);
});

test('Übersetzung: alle Meldungen aus der Sicherheitsprüfung, in jeder Sprache', async () => {
  const texte = [D.PROTECTED, 'Geschützte PDFs (Kopier- oder Druckschutz) lassen sich nicht einfügen.', 'Diese PDF ist beschädigt. Inkora kann sie anzeigen, aber nicht zuverlässig speichern.',
    'Diese PDF hat zu viele Seiten.', 'Diese PDF ist beschädigt und lässt sich nicht öffnen.', 'Diese PDF enthält zu viele oder zu große Anhänge.',
    'In dieser PDF sind Anhänge beschädigt. Beim Speichern gehen sie verloren.', 'Inkora darf nur Dateien öffnen, die du selbst ausgewählt hast. Wähle diese bitte über „Öffnen“.',
    'Vorsicht bei diesem Anhang', 'Diese Datei kann Programme starten und deinem Computer schaden. Speichere sie nur, wenn du weißt, woher sie kommt.', 'Trotzdem speichern',
    'Das nur ankreuzen, wenn du der Datei vertraust:', 'Ordner zum Öffnen', 'Ordner zum Speichern',
    '12 Einstellungen werden übernommen. Deine aktuellen Einstellungen werden dabei ersetzt.', '12 Einstellungen und ein Hintergrundbild werden übernommen. Deine aktuellen Einstellungen werden dabei ersetzt.'];
  const zusammen = ['Datei konnte nicht geöffnet werden: Diese PDF hat zu viele Seiten.', 'Speichern fehlgeschlagen: ' + D.PROTECTED, '„Akte.pdf“ konnte nicht eingefügt werden: Diese PDF hat zu viele Seiten.'];
  const offen = [];
  for (const l of ['en', 'es', 'fr', 'it', 'ja', 'ko', 'nl', 'pl', 'pt', 'ru', 'tr', 'uk', 'zh']) {
    // jede Sprache in einem eigenen Rahmen: eingestellt wird sie einmal je Seite
    const f = document.createElement('iframe');
    const aus = new Promise((r) => { window.uebersetzt = r; });
    f.srcdoc = `<script type="module">import { initI18n, t } from '/src/i18n.js'; initI18n('${l}'); parent.uebersetzt(${JSON.stringify([...texte, ...zusammen])}.map(t));</${'script'}>`;
    document.body.append(f);
    const r = await aus;
    f.remove();
    texte.forEach((x, i) => { if (r[i] === x) offen.push(l + ': ' + x); });
    // zusammengesetzt: der hintere Teil steht übersetzt im Ganzen, der Dateiname bleibt
    [3, 0, 3].forEach((k, i) => { const z = r[texte.length + i]; if (!z.includes(r[k]) || (i === 2 && !z.includes('Akte.pdf'))) offen.push(l + ': ' + z); });
  }
  gleich(offen, []);
});
