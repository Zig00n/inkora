// Speichern und Weitergeben: nichts Weggelassenes bleibt versteckt in der Datei, und nichts geht kaputt
import { PDFDocument, PDFName, PDFString, PDFHexString, PDFDict, PDFArray, PDFRawStream, PDFRef, decodePDFRawStream } from 'pdf-lib';
import { Doc } from '../src/doc.js';
import { buildPdf } from '../src/export.js';
import { extractDoc } from '../src/pages.js';
import { test, gleich, wahr } from './pruef.js';

const N = PDFName.of, latin1 = (b) => new TextDecoder('latin1').decode(b);
/** Der komplette Inhalt einer PDF als Text: alle Objekte, auch die, auf die nichts mehr zeigt */
async function alles(bytes) {
  const d = await PDFDocument.load(bytes, { updateMetadata: false }), out = [];
  const zeig = (o) => {
    if (o instanceof PDFDict) for (const [k, v] of o.entries()) { out.push(k.asString()); zeig(v); }
    else if (o instanceof PDFArray) o.asArray().forEach(zeig);
    else if (o instanceof PDFRawStream) { zeig(o.dict); try { out.push(latin1(decodePDFRawStream(o).decode()).replace(/<((?:[0-9A-F]{2})+)>/g, (_, x) => latin1(Uint8Array.from(x.match(/../g), (b) => parseInt(b, 16))))); } catch { out.push(latin1(o.contents)); } }
    else if (o instanceof PDFString || o instanceof PDFHexString) out.push(o.decodeText());
    else out.push(String(o));
  };
  for (const [, o] of d.context.enumerateIndirectObjects()) zeig(o);
  return out.join('\n');
}
/** PDF mit Text „S1“, „S2“ … und allem, was von einer Seite auf andere zeigen kann. geheim: diese Seiten (ab 0) tragen „GEHEIM“ */
async function vernetzt(n, geheim) {
  const d = await PDFDocument.create(), c = d.context, seiten = [];
  for (let i = 0; i < n; i++) { const p = d.addPage([300, 400]); seiten.push(p); }
  const g = (i) => (geheim.includes(i) ? 'GEHEIM' : 'offen') + (i + 1), form = d.getForm();
  seiten.forEach((p, i) => {
    p.drawText(`S${i + 1} ${g(i)}`, { x: 20, y: 300 });
    const f = form.createTextField('feld.' + g(i)); f.setText('Wert ' + g(i)); f.addToPage(p, { x: 20, y: 200, width: 100, height: 20 });
    // Links zu allen Seiten: direkt, als Aktion und über einen Namen
    seiten.forEach((q, k) => {
      const l = c.register(c.obj({ Type: 'Annot', Subtype: 'Link', Rect: [20 + k * 30, 20, 45 + k * 30, 40], P: p.ref, ...(k % 3 === 0 ? { Dest: [q.ref, 'XYZ', 0, 400, 0] } : k % 3 === 1 ? { A: { S: 'GoTo', D: [q.ref, 'Fit'] } } : { Dest: PDFString.of('ziel' + g(k)) }) }));
      p.node.addAnnot(l);
    });
  });
  const cat = d.catalog;
  cat.set(N('Names'), c.obj({ Dests: { Names: seiten.flatMap((p, i) => [PDFString.of('ziel' + g(i)), c.obj({ D: [p.ref, 'Fit'] })]) } }));
  cat.set(N('OpenAction'), c.obj([seiten[geheim[0] ?? 0].ref, 'Fit']));
  // Gliederung: Kapitel mit je einem Unterpunkt
  const root = c.nextRef(), ks = seiten.map(() => [c.nextRef(), c.nextRef()]);
  seiten.forEach((p, i) => {
    c.assign(ks[i][0], c.obj({ Title: PDFString.of('Kapitel ' + g(i)), Parent: root, Dest: i % 2 ? PDFString.of('ziel' + g(i)) : c.obj([p.ref, 'Fit']), First: ks[i][1], Last: ks[i][1], Count: 1, ...(i ? { Prev: ks[i - 1][0] } : {}), ...(i < n - 1 ? { Next: ks[i + 1][0] } : {}) }));
    c.assign(ks[i][1], c.obj({ Title: PDFString.of('Abschnitt ' + g(i)), Parent: ks[i][0], A: { S: 'GoTo', D: [p.ref, 'Fit'] } }));
  });
  c.assign(root, c.obj({ Type: 'Outlines', First: ks[0][0], Last: ks[n - 1][0], Count: n * 2 }));
  cat.set(N('Outlines'), root);
  // Struktur für Vorleseprogramme mit Bildbeschreibungen
  const st = c.nextRef(), els = seiten.map((p, i) => c.register(c.obj({ S: 'Figure', P: st, Pg: p.ref, Alt: PDFString.of('Bild ' + g(i)), K: 0 })));
  c.assign(st, c.obj({ Type: 'StructTreeRoot', K: els, ParentTree: { Nums: els.flatMap((e, i) => [i, [e]]) } }));
  cat.set(N('StructTreeRoot'), st);
  seiten.forEach((p, i) => p.node.set(N('StructParents'), c.obj(i)));
  return d.save();
}
const oeffne = (bytes, name = 'test.pdf') => Doc.open({ name, bytes: new Uint8Array(bytes) });
/** Ziele der Links einer Seite als Seitennummern (ab 0), null = Ziel gibt es nicht */
async function linkZiele(doc, i) {
  const an = (await (await doc.pdf.getPage(i + 1)).getAnnotations()).filter((a) => a.subtype === 'Link').sort((a, b) => a.rect[0] - b.rect[0]);
  const out = [];
  for (const a of an) { const d = typeof a.dest === 'string' ? await doc.pdf.getDestination(a.dest) : a.dest; try { out.push(d?.[0] ? await doc.pdf.getPageIndex(d[0]) : null); } catch { out.push('kaputt'); } }
  return out;
}
const titel = (l) => (l || []).flatMap((o) => [o.title, ...titel(o.items)]);

test('Speichern: unveränderte Dokumente behalten Gliederung, Links, Formular und Struktur', async () => {
  const d = await oeffne(await buildPdf(await oeffne(await vernetzt(3, [])))), txt = await alles(await buildPdf(d));
  gleich(d.pages.length, 3);
  gleich(titel(await d.getOutline()), ['Kapitel offen1', 'Abschnitt offen1', 'Kapitel offen2', 'Abschnitt offen2', 'Kapitel offen3', 'Abschnitt offen3']);
  for (let i = 0; i < 3; i++) gleich(await linkZiele(d, i), [0, 1, 2]);
  gleich([...(await d.pdf.getFieldObjects()).keys()].filter((k) => /offen\d$/.test(k)).length, 3);
  for (const s of ['Bild offen1', 'Bild offen3', 'Wert offen2']) wahr(txt.includes(s), s + ' fehlt');
});

for (const flatten of [false, true]) test(`Export: weggelassene Seiten sind nicht mehr in der Datei (${flatten ? 'flach' : 'normal'})`, async () => {
  const doc = await oeffne(await vernetzt(4, [1, 3]));
  const bytes = await buildPdf(await extractDoc(doc, [0, 2]), { flatten }), txt = await alles(bytes);
  wahr(!txt.includes('GEHEIM'), 'noch da: ' + [...new Set(txt.match(/.{0,30}GEHEIM\d/g))].join(' | '));
  const d = await oeffne(bytes);
  gleich(d.pages.length, 2);
  gleich(titel(await d.getOutline()), ['Kapitel offen1', 'Abschnitt offen1', 'Kapitel offen3', 'Abschnitt offen3']);
  gleich([await linkZiele(d, 0), await linkZiele(d, 1)], [[0, null, 1, null], [0, null, 1, null]]);
  for (const s of ['S1 offen1', 'Bild offen3', 'Wert offen1', 'Wert offen3']) wahr(txt.includes(s), s + ' fehlt');
});

test('Speichern: gelöschte Seiten sind nach dem Speichern weg, das Original bleibt offen nutzbar', async () => {
  const doc = await oeffne(await vernetzt(3, [1]));
  doc.pages.splice(1, 1);
  for (let k = 0; k < 2; k++) wahr(!(await alles(await buildPdf(doc))).includes('GEHEIM'), 'noch da');
});

test('Einfügen: von anderen PDFs kommen nur die gewählten Seiten mit', async () => {
  const doc = Doc.blank('blank', 'A4', 1);
  const pages = await doc.addPdf(new Uint8Array(await vernetzt(4, [1, 3])));
  doc.pages.push(pages[0], pages[2]);
  const bytes = await buildPdf(doc), txt = await alles(bytes);
  wahr(!txt.includes('GEHEIM'), 'noch da: ' + [...new Set(txt.match(/.{0,30}GEHEIM\d/g))].join(' | '));
  const d = await oeffne(bytes);
  gleich([(await linkZiele(d, 1))[0], (await linkZiele(d, 1))[1]], [1, null]);
});

test('Duplizierte Seiten: beide da, Links zeigen auf echte Seiten', async () => {
  const doc = await oeffne(await vernetzt(3, []));
  doc.pages.push({ ...structuredClone(doc.pages[0]), id: 'kopie' });
  const d = await oeffne(await buildPdf(doc));
  gleich(d.pages.length, 4);
  gleich(await linkZiele(d, 0), [0, 1, 2]);
  wahr((await linkZiele(d, 3)).every((z) => z !== 'kaputt'), 'kaputtes Ziel');
});

/** PDF mit Anhängen in einem verzweigten Namensbaum, wie andere Programme sie schreiben */
async function mitAnhaengen() {
  const d = await PDFDocument.create(), c = d.context;
  d.addPage([200, 200]);
  const datei = (name, text, key) => { const s = c.register(c.flateStream(text, { Type: 'EmbeddedFile' })); return c.register(c.obj({ Type: 'Filespec', F: PDFString.of(name), UF: PDFString.of(name), EF: { [key]: s } })); };
  const a = datei('a.txt', 'GEHEIM a', 'F'), b = datei('b.txt', 'GEHEIM b', 'UF');
  const kid = (n, f) => c.register(c.obj({ Limits: [PDFString.of(n), PDFString.of(n)], Names: [PDFString.of(n), f] }));
  d.catalog.set(N('Names'), c.obj({ EmbeddedFiles: { Kids: [kid('a.txt', a), kid('b.txt', b)] } }));
  d.catalog.set(N('AF'), c.obj([a, b]));
  return d.save();
}
test('Anhänge: entfernte Anhänge sind wirklich weg, die anderen bleiben', async () => {
  const doc = await oeffne(await mitAnhaengen());
  gleich(doc.attachments.map((x) => x.name), ['a.txt', 'b.txt']);
  doc.attachments = [{ name: 'neu.txt', data: new TextEncoder().encode('neu') }];
  const bytes = await buildPdf(doc);
  wahr(!(await alles(bytes)).includes('GEHEIM'), 'noch da');
  gleich((await oeffne(bytes)).attachments.map((x) => [x.name, latin1(x.data)]), [['neu.txt', 'neu']]);
});

test('Anhänge: Namen mit Klammern und anderen Schriften beschädigen die Datei nicht', async () => {
  const doc = await oeffne(await vernetzt(1, []));
  const namen = ['a(.pdf', 'b).pdf', 'Щит Ψ.docx', '日本語（）.txt', 'ganz normal.pdf'];
  doc.pages[0].annots = [{ id: 'x1', type: 'ink', color: '#111111', width: 2, points: [[10, 10, 1], [50, 50, 1]] }];
  doc.attachments = namen.map((name) => ({ name, data: new TextEncoder().encode(name) }));
  const d = await oeffne(await buildPdf(doc));
  gleich(d.attachments.map((x) => [x.name, new TextDecoder().decode(x.data)]).sort(), namen.map((x) => [x, x]).sort());
  gleich([d.pages.length, d.pages[0].annots.length], [1, 1]);
});

test('Geschützte PDFs: ansehen geht, Speichern bricht mit klarer Meldung ab', async () => {
  const bytes = new Uint8Array(await (await fetch(new URL('./geschuetzt.pdf', import.meta.url))).arrayBuffer());
  const doc = await oeffne(bytes);
  gleich([doc.locked, (await doc.textItems(doc.pages[0]))[0].str], [true, 'Geschuetzt']);
  let fehler = null;
  try { await buildPdf(doc); } catch (e) { fehler = e.message; }
  wahr(/geschützt/i.test(fehler || ''), 'Meldung: ' + fehler);
  // auch als Teil eines anderen Dokuments
  const ziel = Doc.blank('blank', 'A4', 1);
  fehler = null;
  try { await ziel.addPdf(bytes); } catch (e) { fehler = e.message; }
  wahr(/geschützt/i.test(fehler || ''), 'Einfügen: ' + fehler);
  gleich((await oeffne(await vernetzt(1, []))).locked, false);
});

/** Bild links rot, rechts blau */
function zweifarbig(typ = 'image/png') { const c = document.createElement('canvas'); c.width = 80; c.height = 40; const g = c.getContext('2d'); g.fillStyle = '#ff0000'; g.fillRect(0, 0, 40, 40); g.fillStyle = '#0000ff'; g.fillRect(40, 0, 40, 40); return c.toDataURL(typ, 1); }
test('Export: von zugeschnittenen Bildern geht nur der sichtbare Teil mit', async () => {
  const doc = Doc.blank('blank', 'A4', 1), bild = zweifarbig();
  doc.assets = { b1: bild, b2: bild };
  doc.pages[0].annots = [
    { id: 'i1', type: 'image', asset: 'b1', x: 10, y: 10, w: 40, h: 40, crop: { x: 0.5, y: 0, w: 0.5, h: 1 } },
    { id: 'i2', type: 'image', asset: 'b2', x: 10, y: 90, w: 80, h: 40 },
  ];
  const d = await oeffne(await buildPdf(await extractDoc(doc, [0]))), [a, b] = d.pages[0].annots;
  const px = async (url) => { const i = new Image(); i.src = url; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); return [i.width, i.height, ...g.getImageData(0, 0, 1, 1).data]; };
  gleich([a.crop, await px(d.assets[a.asset])], [undefined, [40, 40, 0, 0, 255, 255]]);
  gleich([b.crop, await px(d.assets[b.asset])], [undefined, [80, 40, 255, 0, 0, 255]]);
  gleich([doc.pages[0].annots[0].crop.x, doc.assets.b1 === bild], [0.5, true]); // das offene Dokument bleibt, wie es ist
  // beim normalen Speichern bleibt das ganze Bild erhalten (wiederherstellbar)
  gleich((await oeffne(await buildPdf(doc))).pages[0].annots[0].crop, { x: 0.5, y: 0, w: 0.5, h: 1 });
});

test('Speichern: Anmerkungen verschwinden auch, wenn ein anderes Programm die Inhalte zusammengelegt hat', async () => {
  const doc = Doc.blank('blank', 'A4', 1);
  doc.pages[0].annots = [{ id: 'x1', type: 'rect', color: '#ff0000', width: 3, x: 10, y: 10, w: 77.25, h: 50 }];
  const p = await PDFDocument.load(await buildPdf(doc), { updateMetadata: false }), c = p.context, page = p.getPage(0);
  const ops = page.node.Contents().asArray().map((r) => latin1(decodePDFRawStream(c.lookup(r)).decode())).join('\n');
  wahr(ops.includes('77.25'), 'Testaufbau');
  page.node.set(N('Contents'), c.register(c.flateStream(ops)));
  const d = await oeffne(await p.save());
  gleich(d.pages[0].annots.length, 1);
  d.pages[0].annots = [];
  wahr(!(await alles(await buildPdf(d))).includes('77.25'), 'gelöschtes Rechteck ist noch in der Datei');
});
