// Speichern als PDF (Anmerkungen sichtbar in jedem PDF-Programm + bearbeitbar in Inkora) und Drucken.
import { PDFDocument, PDFName, PDFString, PDFArray, PDFDict, PDFRawStream, PDFStream, PDFRef, StandardFonts, rgb, decodePDFRawStream } from 'pdf-lib';
import { OCG_NAME, DATA_FILE, PROTECTED, pdfjs, PAPER } from './doc.js';
import { removeAttachments, safeAttachmentNames, numberPages, sweep } from './aufraeumen.js';
import { fittedPage, rasterRegions, sheetsFor, tilesFor, touches } from './endless.js';
import { drawPageAnnots, patternShapes, drawPattern, isHl, inkPolys, fillAlpha, isVector, layerOf, stacks, minWidth, bbox, arrowGeom } from './draw.js';
import { drawObjects } from './rasterize.js';
import { viewportTransform, mMul, mInv } from './util.js';
import { t } from './i18n.js';

const MARK = PDFName.of('InkoraOverlay'), IMAGES = PDFName.of('InkoraImages'); // Kennzeichen der eigenen Ebene und die Bilder, die sie benutzt
export const MAX_SIDE = 14400; // pt, größte Seitenlänge, die PDF-Programme ohne größere Einheit öffnen

const isHuge = (size) => size.w * size.h > 2.2e6; // größer als A2: ein Bild der ganzen Seite wäre zu groß

/** Rendert Anmerkungen einer Seite als Bilder (Textmarker / Rest) – normal eines je Seite, auf sehr großen Seiten oder
 *  mit tight je Bereich eines. Liefert [{ x, y, w, h, hl, ink }] */
async function renderOverlay(doc, page, annots, size, scale, tight = false) {
  if (!annots.length) return [];
  page = { ...page, annots };
  await waitImages(doc, page);
  let regions = tight || isHuge(size) ? rasterRegions(annots, size, scale) : [];
  if (!isHuge(size) && (!tight || regions.length > 24)) regions = [{ x: 0, y: 0, ...size, scale }];
  const out = [];
  for (const r of regions) out.push({ ...r, ...(await renderRegion(doc, page, r)) });
  return out;
}

/** Striche und Formen in Schichten [{ cut, list }]: Radierte Striche (Maske) gehen nur als Bild ins PDF – PDF-Vektoren können
 *  die Radierspur nicht einfach ausstanzen –, alles andere als Vektor. Damit trotzdem oben bleibt, was oben liegt, wechseln
 *  sich die Schichten ab; getrennt wird nur, wo man den Unterschied sieht (überlappend und andere Farbe oder gefüllt) */
function vectorLayers(list) {
  const out = [], boxes = new Map(list.map((a) => [a, bbox(a)]));
  const same = (a, b) => a.color === b.color && !a.fill && !b.fill && (a.opacity ?? 1) === 1 && (b.opacity ?? 1) === 1;
  const covers = (a, b) => { const p = boxes.get(a), q = boxes.get(b); return p.x < q.x + q.w && p.x + p.w > q.x && p.y < q.y + q.h && p.y + p.h > q.y && !same(a, b); };
  for (const a of list) {
    const cut = !!a.cut;
    let into = null;
    for (let i = out.length - 1; i >= 0; i--) {
      if (out[i].cut === cut) into = out[i];
      if (i && out[i].list.some((b) => covers(a, b))) break; // tiefer darf a nicht
    }
    if (into) into.list.push(a); else out.push({ cut, list: [a] });
  }
  return out;
}

async function renderRegion(doc, page, r) {
  const { scale } = r;
  const make = () => {
    const c = document.createElement('canvas');
    c.width = Math.ceil(r.w * scale);
    c.height = Math.ceil(r.h * scale);
    const ctx = c.getContext('2d');
    ctx.setTransform(scale, 0, 0, scale, -r.x * scale, -r.y * scale);
    return [c, ctx];
  };
  const hasHl = page.annots.some(isHl);
  const hasInk = page.annots.some((a) => !isHl(a));
  const [hlC, hlCtx] = make();
  const [inkC, inkCtx] = make();
  drawPageAnnots(inkCtx, hlCtx, page, doc);
  await drawObjects(inkCtx, page, scale, r);
  return { hl: hasHl ? hlC : null, ink: hasInk ? inkC : null };
}

/** Komprimieren, nativ und nicht im Hauptfaden */
const deflate = async (b) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());

/** Zeichenfläche als Bild ins PDF – Pixel direkt statt PNG (kodieren, wieder dekodieren, neu packen hielt
 *  das Autospeichern bei radierten Seiten ~2 s im Hauptfaden fest); gepackt wird nativ im Hintergrund */
async function embedCanvas(pdfDoc, c) {
  const { width: w, height: h } = c, px = c.getContext('2d').getImageData(0, 0, w, h).data, n = w * h;
  const rgb = new Uint8Array(n * 3), alpha = new Uint8Array(n);
  for (let i = 0, j = 0, k = 0; i < n; i++, j += 4, k += 3) { rgb[k] = px[j]; rgb[k + 1] = px[j + 1]; rgb[k + 2] = px[j + 2]; alpha[i] = px[j + 3]; }
  const [zc, za] = await Promise.all([deflate(rgb), deflate(alpha)]);
  const ctx = pdfDoc.context, base = { Type: 'XObject', Subtype: 'Image', Width: w, Height: h, BitsPerComponent: 8, Filter: 'FlateDecode' };
  const smask = ctx.register(ctx.stream(za, { ...base, ColorSpace: 'DeviceGray' }));
  return ctx.register(ctx.stream(zc, { ...base, ColorSpace: 'DeviceRGB', SMask: smask }));
}

function waitImages(doc, page) {
  const ids = page.annots.filter((a) => a.type === 'image').map((a) => a.asset);
  return Promise.all(ids.map((id) => new Promise((res) => {
    const img = new Image();
    img.onload = img.onerror = res;
    img.src = doc.assets[id];
  })));
}

/** Entfernt Inkora-Overlays eines früheren Speicherns. Nur wenn die Datei auch die bearbeitbaren Daten dazu hat (own), denn dann werden sie
 *  neu gezeichnet. Sonst (flacher Export, Anhang von einem anderen Programm entfernt) sind sie der Inhalt selbst und werden fester Teil der Seite */
function stripOldOverlay(pdfDoc, page, own) {
  const ctx = pdfDoc.context, images = new Set();
  let found = false, all = false; // all: bis 0.4.2 stand nicht dabei, welche Bilder dazugehören: dann alle eigenen
  const contents = page.node.Contents();
  if (contents instanceof PDFArray) {
    for (let i = contents.size() - 1; i >= 0; i--) {
      const ref = contents.get(i);
      const s = ctx.lookup(ref);
      if ((s instanceof PDFRawStream || s instanceof PDFStream) && s.dict.get(MARK)) {
        found = true;
        if (!own) { keepOverlay(ctx, ref, s); continue; }
        const list = s.dict.lookupMaybe(IMAGES, PDFArray);
        if (list) for (const name of list.asArray()) images.add(name); else all = true;
        contents.remove(i);
        if (ref instanceof PDFRef) ctx.delete(ref); // nicht als Leiche in der Datei lassen
      }
    }
  }
  if (!own) return;
  if (!found) return cutMerged(ctx, page.node, contents);
  // alte Overlay-Bilder entfernen
  const res = page.node.Resources();
  const xo = res?.lookupMaybe(PDFName.of('XObject'), PDFDict);
  for (const key of xo ? xo.keys() : []) {
    if (!images.has(key) && !(all && key.asString().startsWith('/Inkora'))) continue;
    const ref = xo.get(key);
    xo.delete(key);
    if (ref instanceof PDFRef) {
      const img = ctx.lookup(ref);
      const smask = img?.dict?.get(PDFName.of('SMask'));
      if (smask instanceof PDFRef) ctx.delete(smask);
      ctx.delete(ref);
    }
  }
}

const toText = (b) => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return s; };

/** Ein anderes Programm hat die Inhalte der Seite zusammengelegt, die Kennzeichen sind weg: die eigene Ebene aus den Zeichenbefehlen schneiden,
 *  sonst bliebe Gelöschtes in anderen PDF-Programmen sichtbar */
function cutMerged(ctx, node, contents) {
  const dict = (key) => { const d = node.Resources()?.lookup(PDFName.of(key)); return d instanceof PDFDict ? d : null; };
  const name = (o) => { const n = o instanceof PDFDict && o.lookup(PDFName.of('Name')); return n?.decodeText?.(); };
  const layers = (dict('Properties')?.entries() || []).filter(([, v]) => name(ctx.lookup(v)) === OCG_NAME).map(([k]) => k.asString().replace(/[^\w/]/g, '\\$&'));
  const parts = (contents instanceof PDFArray ? contents.asArray() : [contents]).map((r) => ctx.lookup(r));
  if (!layers.length || !parts.every((s) => s instanceof PDFRawStream)) return;
  let text;
  try { text = parts.map((s) => toText(decodePDFRawStream(s).decode())).join('\n'); } catch { return; }
  const cut = [], rest = text.replace(new RegExp(`/OC\\s*(?:${layers.join('|')})\\s+BDC\\s[^]*?\\sEMC(?=\\s|$)`, 'g'), (m) => { cut.push(m); return ''; });
  if (!cut.length) return;
  node.set(PDFName.of('Contents'), ctx.register(ctx.flateStream(Uint8Array.from(rest, (c) => c.charCodeAt(0)))));
  const drawn = (s) => new Set([...s.matchAll(/\/([^\s/]+)\s+Do\b/g)].map((m) => m[1])), still = drawn(rest);
  for (const n of drawn(cut.join('\n'))) if (!still.has(n)) dict('XObject')?.delete(PDFName.of(n));
}

/** Overlay ohne bearbeitbare Daten: gehört ab jetzt fest zur Seite und nicht mehr zur eigenen Ebene */
function keepOverlay(ctx, ref, s) {
  const ops = s instanceof PDFRawStream ? new TextDecoder('latin1').decode(decodePDFRawStream(s).decode()) : '';
  if (ops.includes('/OC /InkoraOC BDC')) ctx.assign(ref, ctx.flateStream(ops.replace('/OC /InkoraOC BDC', '/Inkora BMC')));
  else s.dict.delete(MARK);
}

function getOrCreateOcg(pdfDoc) {
  const ctx = pdfDoc.context;
  let ocp = pdfDoc.catalog.lookupMaybe(PDFName.of('OCProperties'), PDFDict);
  if (ocp) {
    const ocgs = ocp.lookupMaybe(PDFName.of('OCGs'), PDFArray);
    for (let i = 0; ocgs && i < ocgs.size(); i++) {
      const g = ocgs.lookup(i, PDFDict);
      const n = g?.lookup(PDFName.of('Name'));
      if ((n?.decodeText?.() ?? n?.asString?.()) === OCG_NAME) return ocgs.get(i);
    }
  }
  const ocgRef = ctx.register(ctx.obj({ Type: 'OCG', Name: PDFString.of(OCG_NAME) }));
  if (!ocp) {
    ocp = ctx.obj({ OCGs: [], D: { Order: [], ON: [] } });
    pdfDoc.catalog.set(PDFName.of('OCProperties'), ocp);
  }
  const push = (dict, key) => {
    let a = dict.lookupMaybe(PDFName.of(key), PDFArray);
    if (!a) { a = ctx.obj([]); dict.set(PDFName.of(key), a); }
    a.push(ocgRef);
  };
  push(ocp, 'OCGs');
  const d = ocp.lookupMaybe(PDFName.of('D'), PDFDict);
  if (d) { push(d, 'Order'); if (d.lookupMaybe(PDFName.of('ON'), PDFArray) || !d.get(PDFName.of('BaseState'))) push(d, 'ON'); }
  return ocgRef;
}

/**
 * Baut die PDF. flatten=true: ohne Inkora-Daten (reine Weitergabe-Kopie).
 * progress(i, n) für Fortschrittsanzeige.
 * split (nur mit flatten): endlose Seiten auf Papier verteilen, z. B. 'A4P'; sonst werden sie eine große Seite.
 * tiles (mit split): zu breite endlose Seiten nicht verkleinern, sondern auf Blätter nebeneinander verteilen, mit Übersicht.
 * thin: Druckstift-Striche (Flächen) auch stark verkleinert sichtbar halten; Vorgabe: bei großen endlosen Seiten.
 * maxSide: größte Seitenlänge, die PDF-Programme öffnen – darüber wird mit größerer Einheit (UserUnit) gespeichert.
 */
export async function buildPdf(doc, { flatten = false, scale = 3, progress, overlay = true, split = null, tiles = false, maxSide = MAX_SIDE, thin = null } = {}) {
  const pdfDoc = doc.bytes
    ? await PDFDocument.load(doc.bytes, { ignoreEncryption: true, updateMetadata: false })
    : await PDFDocument.create();
  if (pdfDoc.isEncrypted) throw new Error(PROTECTED); // pdf-lib kann nicht entschlüsseln und würde Unlesbares schreiben
  const ctx = pdfDoc.context;
  const pages = doc.pages.map(fittedPage);
  const srcPages = doc.bytes ? pdfDoc.getPages() : [];
  // pdf-lib und die Anzeige (PDF.js) lesen beschädigte Dateien manchmal verschieden: dann lägen die Anmerkungen auf anderen Seiten
  if (doc.bytes && srcPages.length !== doc.sources.get('main').pdf.numPages) throw new Error('Diese PDF ist beschädigt. Inkora kann sie anzeigen, aber nicht zuverlässig speichern.');
  let nr = numberPages(pdfDoc);
  // Erst alle alten Overlays entfernen (Ressourcen können zwischen Seiten geteilt sein)
  for (const sp of srcPages) stripOldOverlay(pdfDoc, sp, doc.sources.get('main')?.own);

  // Seiten in Modell-Reihenfolge neu aufbauen (Duplikate werden kopiert)
  const used = new Set();
  const needCopy = [];
  const foreign = new Map(); // srcId -> [modelIndex]
  pages.forEach((p, i) => {
    if (p.kind !== 'pdf') return;
    const s = p.src || 'main';
    if (s !== 'main') { if (!foreign.has(s)) foreign.set(s, []); foreign.get(s).push(i); return; }
    if (used.has(p.index)) needCopy.push(i);
    used.add(p.index);
  });
  const copies = new Map();
  if (needCopy.length) {
    const cp = await pdfDoc.copyPages(pdfDoc, needCopy.map((i) => doc.pages[i].index));
    needCopy.forEach((i, k) => copies.set(i, cp[k]));
  }
  // Seiten aus weiteren eingefügten PDFs übernehmen
  for (const [s, idxs] of foreign) {
    const other = await PDFDocument.load(doc.sources.get(s).bytes, { ignoreEncryption: true, updateMetadata: false });
    if (other.isEncrypted) throw new Error(PROTECTED);
    nr = numberPages(other, nr);
    for (const op of other.getPages()) stripOldOverlay(other, op, doc.sources.get(s).own);
    const cp = await pdfDoc.copyPages(other, idxs.map((i) => doc.pages[i].index));
    idxs.forEach((i, k) => copies.set(i, cp[k]));
  }
  for (let i = pdfDoc.getPageCount() - 1; i >= 0; i--) pdfDoc.removePage(i);
  // früher gespeicherte Fassung endloser Seiten: wird unten neu gebaut, sonst bliebe sie bei jedem Speichern als Leiche zurück
  for (const i of doc.sources.get('main')?.regen || []) {
    const c = srcPages[i].node.Contents();
    if (c instanceof PDFArray) for (const ref of c.asArray()) if (ref instanceof PDFRef) ctx.delete(ref);
    ctx.delete(srcPages[i].ref);
  }

  const ocgRef = flatten ? null : getOrCreateOcg(pdfDoc);
  for (let i = 0; i < pages.length; i++) {
    progress?.(i, pages.length);
    const p = pages[i];
    if (p.grow && split && flatten) { await addSheets(pdfDoc, doc, p, split, scale, tiles); continue; }
    const unit = p.kind === 'blank' ? Math.max(1, Math.ceil(Math.max(p.w, p.h) / maxSide)) : 1;
    let page;
    if (p.kind === 'pdf') {
      page = copies.get(i) || srcPages[p.index];
      pdfDoc.addPage(page);
    } else {
      page = pdfDoc.addPage([p.w / unit, p.h / unit]);
      if (unit > 1) page.node.set(PDFName.of('UserUnit'), ctx.obj(unit));
      setContent(pdfDoc, page, `q ${f5(1 / unit)} 0 0 ${f5(-1 / unit)} 0 ${f5(p.h / unit)} cm\n${patternOps(p.pattern, p.w, p.h, { endless: p.grow, at: p.fit })}Q\n`);
    }
    const totalRot = doc.totalRotation(p);
    page.node.set(PDFName.of('Rotate'), ctx.obj(totalRot));

    if (!p.annots.length || !overlay) continue;
    const size = doc.pageSize(p);
    // Freihand-Striche als Vektoren (gestochen scharf in jedem Zoom), Rest als Bild
    const isVec = (a) => isVector(a) && (a.type !== 'ink' || a.points?.length);
    if (!p.annots.some((a) => !isVector(a) || isVec(a))) continue;

    // Transformation: Bild (Einheitsquadrat) → Ansicht (y nach unten) → PDF-Benutzerraum
    const view = p.kind === 'pdf' ? p.view : [0, 0, p.w, p.h];
    const vt = viewportTransform(view, totalRot);
    const place = (r) => mMul(mInv(vt.transform), [r.w, 0, 0, -r.h, r.x, r.y + r.h]).map((n) => +n.toFixed(5)).join(' ');

    let { Resources, Contents } = page.node.normalizedEntries();
    if (!Contents) { Contents = ctx.obj([]); page.node.set(PDFName.of('Contents'), Contents); } // leere Seite ohne Inhaltsstrom
    const xo = Resources.lookupMaybe(PDFName.of('XObject'), PDFDict) || (() => { const d = ctx.obj({}); Resources.set(PDFName.of('XObject'), d); return d; })();
    let ops = 'Q q\n' + (unit > 1 ? `${f5(1 / unit)} 0 0 ${f5(1 / unit)} 0 0 cm\n` : '');
    if (ocgRef) {
      const props = Resources.lookupMaybe(PDFName.of('Properties'), PDFDict) || (() => { const d = ctx.obj({}); Resources.set(PDFName.of('Properties'), d); return d; })();
      props.set(PDFName.of('InkoraOC'), ocgRef);
      ops += '/OC /InkoraOC BDC\n';
    }
    const gsDict = () => Resources.lookupMaybe(PDFName.of('ExtGState'), PDFDict) || (() => { const d = ctx.obj({}); Resources.set(PDFName.of('ExtGState'), d); return d; })();
    const VM = mInv(vt.transform).map((n) => +n.toFixed(5)).join(' ');
    const vecOps = (list, hl) => {
      if (!list.length) return '';
      let o = `q ${VM} cm\n`;
      for (const a of list) o += (a.type === 'ink' ? inkOps : shapeOps)(a, (alpha) => {
        const name = `InkoraA${hl ? 'M' : ''}${Math.round(alpha * 100)}`;
        gsDict().set(PDFName.of(name), ctx.obj({ Type: 'ExtGState', CA: alpha, ca: alpha, ...(hl ? { BM: 'Multiply' } : {}) }));
        return name;
      }, thin ?? (p.grow && Math.max(p.w, p.h) > 3000));
      return o + 'Q\n';
    };
    const images = [];
    const imageOps = async (rs, hl) => {
      let o = '';
      for (const r of rs) {
        const c = hl ? r.hl : r.ink;
        if (!c) continue;
        let n = images.length, name; // frei muss er sein: ein flacher Export kann schon Bilder von Inkora enthalten
        do name = `${flatten ? 'Flat' : 'Inkora'}${hl ? 'HL' : 'Ink'}${i}_${n++}`; while (xo.has(PDFName.of(name)));
        images.push(PDFName.of(name));
        xo.set(PDFName.of(name), await embedCanvas(pdfDoc, c));
        if (hl) gsDict().set(PDFName.of('InkoraMul'), ctx.obj({ Type: 'ExtGState', BM: 'Multiply' }));
        o += `q ${hl ? '/InkoraMul gs ' : ''}${place(r)} cm /${name} Do Q\n`;
      }
      return o;
    };
    for (const annots of stacks(p.annots)) {
      const vec = annots.filter(isVec), ov = await renderOverlay(doc, p, annots.filter((a) => !isVector(a) || (isHl(a) && a.cut)), size, scale);
      ops += await imageOps(ov, true) + vecOps(vec.filter((a) => isHl(a) && !a.cut), true) + await imageOps(ov, false);
      for (const l of vectorLayers(vec.filter((a) => !isHl(a)))) ops += l.cut ? await imageOps(await renderOverlay(doc, p, l.list, size, scale, true), false) : vecOps(l.list, false);
    }
    if (ocgRef) ops += 'EMC\n';
    ops += 'Q\n';
    // flach gibt es keine bearbeitbaren Daten: ohne Kennzeichen, damit es auch ältere Versionen beim Speichern nicht entfernen
    const mark = flatten ? {} : { InkoraOverlay: true, InkoraImages: images };
    const pre = ctx.stream('q\n', mark);
    // komprimiert nur beim Weitergeben: beim (automatischen) Speichern zählt die Zeit, und Vorlagen für Blätter packt addSheets
    const post = flatten && maxSide !== Infinity ? ctx.stream(await deflate(ops), { ...mark, Filter: 'FlateDecode' }) : ctx.stream(ops, mark);
    Contents.insert(0, ctx.register(pre));
    Contents.push(ctx.register(post));
  }

  removeAttachments(pdfDoc);
  for (const at of doc.attachments || []) {
    await pdfDoc.attach(at.data, at.name, { modificationDate: new Date() });
  }
  if (!flatten) {
    const idx = new Map(pages.map((p, i) => [p.id, i]));
    const data = {
      app: 'Inkora', version: 1,
      pages: pages.map((p) => ({ annots: p.annots, ...(p.grow ? { endless: { pattern: p.pattern, w: p.w, h: p.h, base: p.base, x: p.fit[0], y: p.fit[1] } } : {}) })),
      assets: usedAssets(doc),
      bookmarks: (doc.bookmarks || []).filter((b) => idx.has(b.pageId)).map((b) => ({ title: b.title, page: idx.get(b.pageId) })),
    };
    await pdfDoc.attach(new TextEncoder().encode(JSON.stringify(data)), DATA_FILE, {
      mimeType: 'application/json',
      description: t('Bearbeitbare Inkora-Anmerkungen'),
      modificationDate: new Date(),
    });
  }
  await safeAttachmentNames(pdfDoc);
  pdfDoc.setModificationDate(new Date());
  pdfDoc.setProducer('Inkora');
  await sweep(pdfDoc);
  return pdfDoc.save({ useObjectStreams: true });
}

/** Papiergröße zu 'A4P', 'LetterL' … */
export const paperSize = (k) => { const [w, h] = PAPER[k.slice(0, -1)] || PAPER.A4; return k.endsWith('L') ? [h, w] : [w, h]; };

function setContent(pdfDoc, page, ops) {
  page.node.set(PDFName.of('Contents'), pdfDoc.context.obj([pdfDoc.context.register(pdfDoc.context.flateStream(ops))]));
}

/** Seitenhintergrund als PDF-Befehle (y nach unten). Punktreihen als eine gestrichelte Linie mit runden Enden:
 *  einzeln gezeichnet wären es auf großen Seiten Hunderttausende */
function patternOps(pattern, w, h, opts) {
  const { lines, dots } = patternShapes(pattern, w, h, opts);
  let o = '';
  if (pattern?.paper && pattern.paper.toLowerCase() !== '#ffffff') { const c = opts.clip || { x: 0, y: 0, w, h }; o += `${pdfColor(pattern.paper)} rg ${f2(c.x)} ${f2(c.y)} ${f2(c.w)} ${f2(c.h)} re f\n`; }
  for (const l of lines) o += `${pdfColor(l.c)} RG ${f2(l.lw)} w ${f2(l.x1)} ${f2(l.y1)} m ${f2(l.x2)} ${f2(l.y2)} l S\n`;
  const rows = new Map();
  for (const d of dots) rows.has(d.y) ? rows.get(d.y).push(d) : rows.set(d.y, [d]);
  if (dots.length) o += `1 J ${pdfColor(dots[0].c)} RG ${f2(dots[0].r * 2)} w\n`;
  for (const row of rows.values()) {
    const a = row[0], b = row[row.length - 1];
    if (row.length > 1) o += `[0.01 ${f5(row[1].x - a.x - 0.01)}] 0 d `;
    o += `${f2(a.x)} ${f2(a.y)} m ${f2(b.x + 0.01)} ${f2(a.y)} l S\n`;
  }
  return o;
}

const SHEET_GAP = 5; // Linien des Hintergrunds auf dem Papier mindestens so weit auseinander (pt), sonst wird stark Verkleinertes grau

/** Endlose Seite auf Papierseiten verteilt: jedes Blatt bekommt seine Anmerkungen, was über mehrere läuft (langes Textfeld),
 *  liegt nur einmal in der Datei. Der Hintergrund läuft über das ganze Blatt, damit es wie eine normale Notizbuch-Seite aussieht */
async function addSheets(pdfDoc, doc, p, split, scale, tiles) {
  const forms = new Map(), words = new Map(), [pw, ph] = paperSize(split);
  const formOf = async (annots, k, scale = 3) => {
    const key = k + annots.map((a) => a.id).join();
    if (!forms.has(key)) {
      const one = Object.assign(Object.create(Object.getPrototypeOf(doc)), doc, { bytes: null, sources: new Map(), attachments: [], bookmarks: [], pages: [{ ...p, annots, grow: false, pattern: null }] });
      const [form] = await pdfDoc.embedPdf(await buildPdf(one, { flatten: true, scale, maxSide: Infinity, thin: k < 0.5 }));
      // Vorlage davon, unkomprimiert: wird nach dem Einbetten nicht mehr gebraucht, bliebe aber in der Datei. Vorher merken:
      // embed() ergänzt die Liste um Teile, die sich alle Vorlagen teilen
      const own = form.embedder.page.Contents(), refs = own instanceof PDFArray ? own.asArray().filter((r) => r instanceof PDFRef) : [];
      await form.embed();
      for (const ref of refs) pdfDoc.context.delete(ref);
      forms.set(key, form);
    }
    return forms.get(key);
  };
  /** Text als Bild: die Schriften, die jede PDF-App kennt, können kein Kyrillisch, Chinesisch … align: 0 links, 1 rechts */
  const write = async (page, text, x, y, size, color, { bold = false, align = 0 } = {}) => {
    const key = [text, size, color, bold].join('|'), q = Math.max(6, 60 / size);
    if (!words.has(key)) {
      const c = document.createElement('canvas'), g = c.getContext('2d'), font = `${bold ? 600 : 400} ${size * q}px "Segoe UI", system-ui, sans-serif`;
      g.font = font;
      c.width = Math.ceil(g.measureText(text).width) + 4; c.height = Math.ceil(size * q * 1.5);
      g.font = font; g.fillStyle = color; g.textBaseline = 'alphabetic';
      g.fillText(text, 2, size * q * 1.1);
      words.set(key, { ref: await embedCanvas(pdfDoc, c), w: c.width / q, h: c.height / q, base: size * 1.1, name: 'FlatText' + words.size });
    }
    const w = words.get(key);
    page.node.setXObject(PDFName.of(w.name), w.ref);
    return `q ${f5(w.w)} 0 0 ${f5(w.h)} ${f2(x - align * w.w)} ${f2(ph - y - w.h + w.base)} cm /${w.name} Do Q\n`;
  };
  const { sheets, area } = tiles ? tilesFor(p, [pw, ph]) : { sheets: sheetsFor(p, [pw, ph]), area: null };
  if (area && sheets.length > 1) await addOverview(pdfDoc, p, sheets, area, [pw, ph], write, (k) => formOf(p.annots, k, Math.max(0.05, Math.min(1, 2 * k)) * scale));
  for (const s of sheets) {
    const page = pdfDoc.addPage([pw, ph]), { clip: c, tile } = s, back = tile ? c : s;
    let ops = `q ${f5(s.k)} 0 0 ${f5(-s.k)} ${f5(-s.x * s.k)} ${f5((s.y + s.h) * s.k)} cm\n${patternOps(p.pattern, s.w, s.h, { endless: true, clip: back, at: p.fit, gap: SHEET_GAP / s.k })}`;
    for (const [i, r] of s.runs.entries()) {
      page.node.setXObject(PDFName.of('FlatPage' + i), (await formOf(r.annots, s.k, scale)).ref);
      ops += `q ${r.whole ? '' : `${f2(c.x)} ${f2(c.y)} ${f2(c.w)} ${f2(c.h)} re W n `}1 0 0 -1 0 ${f2(p.h)} cm /FlatPage${i} Do Q\n`;
    }
    ops += 'Q\n';
    if (tile && sheets.length > 1) {
      // Marken am Rand: liegen sie beim Nachbarblatt übereinander, passt alles zusammen
      const X = (n) => (n - s.x) * s.k, Y = (n) => ph - (n - s.y) * s.k, [l, r, o, u] = [X(c.x), X(c.x + c.w), Y(c.y), Y(c.y + c.h)], q = tile.core;
      const mark = (x0, y0, x1, y1) => `${f2(x0)} ${f2(y0)} m ${f2(x1)} ${f2(y1)} l S\n`;
      ops += 'q 0.6 0.63 0.68 RG 0.8 w\n';
      for (const x of [tile.left && X(q.x), tile.right && X(q.x + q.w)]) if (x) ops += mark(x, o + 3, x, o + 12) + mark(x, u - 3, x, u - 12);
      for (const y of [tile.up && Y(q.y), tile.down && Y(q.y + q.h)]) if (y) ops += mark(l - 12, y, l - 3, y) + mark(r + 3, y, r + 12, y);
      const next = [tile.right && `${t('rechts weiter:')} ${tile.right}`, tile.down && `${t('unten weiter:')} ${tile.down}`].filter(Boolean).join('   ·   ');
      ops += 'Q\n' + await write(page, `${t('Blatt')} ${tile.name}`, 28, ph - 14, 9, '#6b7080') + (next ? await write(page, next, pw - 28, ph - 14, 9, '#6b7080', { align: 1 }) : '');
    }
    setContent(pdfDoc, page, ops);
  }
}

/** Erste Seite vor nebeneinander gelegten Blättern: die ganze Notiz klein, darauf Rahmen und Namen der Blätter */
async function addOverview(pdfDoc, p, sheets, area, [pw, ph], write, form) {
  const page = pdfDoc.addPage([pw, ph]), top = 78, k = Math.min(1, (pw - 56) / area.w, (ph - top - 28) / area.h);
  const X = (n) => 28 + (n - area.x) * k, Y = (n) => ph - top - (n - area.y) * k;
  let ops = `q ${f5(k)} 0 0 ${f5(-k)} ${f5(X(0))} ${f5(Y(0))} cm\n${f2(area.x)} ${f2(area.y)} ${f2(area.w)} ${f2(area.h)} re W n\n${patternOps(p.pattern, area.w, area.h, { endless: true, clip: area, at: p.fit, gap: SHEET_GAP / k })}`;
  page.node.setXObject(PDFName.of('FlatAll'), (await form(k)).ref);
  ops += `q 1 0 0 -1 0 ${f2(p.h)} cm /FlatAll Do Q\nQ\n`;
  // jeder Name so groß, wie sein Kästchen es zulässt (ein schmales macht die anderen nicht kleiner); die Rahmen richten sich nach dem mittleren
  const sizeOf = ({ core: c, name }) => Math.min(10, (0.55 * c.w * k) / (0.6 * name.length + 0.8), 0.4 * c.h * k);
  const size = sheets.map((s) => sizeOf(s.tile)).sort((a, b) => a - b)[sheets.length >> 1];
  ops += `q 0.427 0.29 1 RG 0.427 0.29 1 rg ${f5(size * 0.11)} w [${f5(size * 0.5)} ${f5(size * 0.3)}] 0 d\n`;
  const edge = (x0, y0, x1, y1) => `${f5(X(x0))} ${f5(Y(y0))} m ${f5(X(x1))} ${f5(Y(y1))} l S\n`;
  for (const { tile: { core: c, left, up } } of sheets) { // gemeinsame Kanten nur einmal, sonst füllen sich die Lücken der Strichelung
    const r = c.x + c.w, u = c.y + c.h;
    ops += (up ? '' : edge(c.x, c.y, r, c.y)) + (left ? '' : edge(c.x, c.y, c.x, u)) + edge(r, c.y, r, u) + edge(c.x, u, r, u);
  }
  ops += 'Q\n' + await write(page, t('Übersicht'), 28, 44, 16, '#1b1b1f', { bold: true }) + await write(page, t('So liegen die Blätter nebeneinander.'), 28, 61, 10, '#6b7080');
  setContent(pdfDoc, page, ops);
  const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const drawn = p.annots.map((a) => [a, bbox(a)]);
  for (const { tile } of sheets) {
    const { core: c, name } = tile, size = sizeOf(tile), gap = size * 0.35, w = bold.widthOfTextAtSize(name, size) + size * 0.8, h = size * 1.4;
    // in eine Ecke, in der nichts steht; sind alle belegt, oben rechts
    const corners = [[1, 0], [1, 1], [0, 1], [0, 0]].map(([r, u]) => [r ? c.x + c.w - (w + gap) / k : c.x + gap / k, u ? c.y + c.h - (h + gap) / k : c.y + gap / k]);
    const [x0, y0] = corners.find(([x, y]) => !drawn.some(([a, b]) => touches(a, b, x, y, x + w / k, y + h / k))) || corners[0], x = X(x0), y = Y(y0) - h;
    page.drawRectangle({ x, y, width: w, height: h, color: rgb(0.427, 0.29, 1) });
    page.drawText(name, { x: x + size * 0.4, y: y + size * 0.35, size, font: bold, color: rgb(1, 1, 1) });
  }
}

const f5 = (n) => +n.toFixed(5);
const f2 = (n) => +n.toFixed(2);
const pathOps = (pts) => pts.map(([x, y], i) => `${f2(x)} ${f2(y)} ${i ? 'l' : 'm'}`).join(' ');
let colorCtx;
function pdfColor(c) {
  colorCtx ||= document.createElement('canvas').getContext('2d');
  colorCtx.fillStyle = '#000';
  colorCtx.fillStyle = c || '#000';
  const h = colorCtx.fillStyle; // normalisiert: #rrggbb oder rgba(...)
  const m = h.startsWith('#') ? [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16)) : h.match(/[\d.]+/g).slice(0, 3).map(Number);
  return m.map((v) => +(v / 255).toFixed(4)).join(' ');
}

/** PDF-Zeichenbefehle für einen Freihand-Strich in Ansichtskoordinaten. gs(alpha) liefert einen ExtGState-Namen. */
export function inkOps(a, gs, thin = false) {
  const col = pdfColor(a.color), alpha = a.opacity ?? 1;
  const pts = a.points;
  let o = 'q ';
  if (alpha < 1 || a.hl) o += `/${gs(alpha)} gs `;
  if (a.fill) o += `q /${gs(fillAlpha(a))} gs ${pdfColor(a.fill)} rg ${pathOps(pts)} h f Q `;
  if (!a.width) return o + 'Q\n';
  if (a.pressure && !a.hl && !a.straight) return o + `${col} rg ${inkPolys(pts, a.width).map((q) => pathOps(q) + ' h').join(' ')} ${thin && alpha === 1 ? `${col} RG 0 w 1 j B` : 'f'} Q\n`; // 0 w = dünnste Linie, die das Gerät kann
  o += `${col} RG ${f2(a.width)} w ${a.hl ? 2 : 1} J 1 j `;
  if (pts.length === 1) o += `${f2(pts[0][0])} ${f2(pts[0][1])} m ${f2(pts[0][0] + 0.01)} ${f2(pts[0][1])} l `;
  else if (a.straight) o += pathOps(pts) + (a.closed ? ' h ' : ' ');
  else {
    // wie strokePath: quadratische Kurven zwischen Mittelpunkten, als kubische Bézier
    let [cx, cy] = pts[0];
    o += `${f2(cx)} ${f2(cy)} m `;
    for (let i = 1; i < pts.length - 1; i++) {
      const [qx, qy] = pts[i], ex = (qx + pts[i + 1][0]) / 2, ey = (qy + pts[i + 1][1]) / 2;
      o += `${f2(cx + (2 / 3) * (qx - cx))} ${f2(cy + (2 / 3) * (qy - cy))} ${f2(ex + (2 / 3) * (qx - ex))} ${f2(ey + (2 / 3) * (qy - ey))} ${f2(ex)} ${f2(ey)} c `;
      cx = ex; cy = ey;
    }
    const l = pts[pts.length - 1];
    o += `${f2(l[0])} ${f2(l[1])} l `;
  }
  return o + 'S Q\n';
}

/** PDF-Zeichenbefehle für Linie/Pfeil/Rechteck/Ellipse (Ansichtskoordinaten) */
export function shapeOps(a, gs) {
  const col = pdfColor(a.color), alpha = a.opacity ?? 1;
  let o = 'q ' + (alpha < 1 ? `/${gs(alpha)} gs ` : '');
  if (a.type === 'line') {
    const { ex, ey, tri } = arrowGeom(a);
    o += `${col} RG ${col} rg ${f2(a.width)} w 1 J `;
    if (a.dash) o += `[${f2(a.width * 3)} ${f2(a.width * 2)}] 0 d `;
    o += `${f2(a.x1)} ${f2(a.y1)} m ${f2(ex)} ${f2(ey)} l S [] 0 d `;
    if (tri) o += pathOps(tri) + ' h f ';
    return o + 'Q\n';
  }
  const x = Math.min(a.x, a.x + a.w), y = Math.min(a.y, a.y + a.h), w = Math.abs(a.w), hh = Math.abs(a.h);
  let path;
  if (a.type === 'rect') path = `${f2(x)} ${f2(y)} ${f2(w)} ${f2(hh)} re`;
  else {
    // Ellipse aus 4 Bézier-Bögen
    const k = 0.5523, cx = x + w / 2, cy = y + hh / 2, rx = w / 2, ry = hh / 2;
    path = `${f2(cx + rx)} ${f2(cy)} m ` +
      `${f2(cx + rx)} ${f2(cy + k * ry)} ${f2(cx + k * rx)} ${f2(cy + ry)} ${f2(cx)} ${f2(cy + ry)} c ` +
      `${f2(cx - k * rx)} ${f2(cy + ry)} ${f2(cx - rx)} ${f2(cy + k * ry)} ${f2(cx - rx)} ${f2(cy)} c ` +
      `${f2(cx - rx)} ${f2(cy - k * ry)} ${f2(cx - k * rx)} ${f2(cy - ry)} ${f2(cx)} ${f2(cy - ry)} c ` +
      `${f2(cx + k * rx)} ${f2(cy - ry)} ${f2(cx + rx)} ${f2(cy - k * ry)} ${f2(cx + rx)} ${f2(cy)} c h`;
  }
  if (a.fill) o += `q /${gs(fillAlpha(a))} gs ${pdfColor(a.fill)} rg ${path} f Q `;
  return o + `${col} RG ${f2(a.width)} w ${path} S Q\n`;
}

function usedAssets(doc) {
  const out = {};
  for (const p of doc.pages) for (const a of p.annots) if (a.type === 'image' && doc.assets[a.asset]) out[a.asset] = doc.assets[a.asset];
  return out;
}

/** Rendert eine Seite komplett (PDF + Anmerkungen) auf ein Canvas. clip: nur dieser Ausschnitt (nur Notizbuch-Seiten, Lage wie in der Ansicht);
 *  endlose Seiten ohne clip auf den Inhalt zugeschnitten */
export async function renderFullPage(doc, p, scale, clip = null) {
  if (!clip) p = fittedPage(p);
  const size = clip || doc.pageSize(p);
  scale = Math.min(scale, 16000 / Math.max(size.w, size.h), Math.sqrt(2e8 / (size.w * size.h))); // größere Bilder bleiben im Browser leer
  const c = document.createElement('canvas');
  c.width = Math.ceil(size.w * scale);
  c.height = Math.ceil(size.h * scale);
  const ctx = c.getContext('2d');
  if (p.kind === 'pdf') {
    const page = await doc.pdfFor(p).getPage(p.index + 1);
    const params = { canvas: c, viewport: page.getViewport({ scale: scale / page.userUnit, rotation: doc.totalRotation(p) }), annotationMode: pdfjs.AnnotationMode.ENABLE_FORMS };
    if (doc.ocFor(p)) params.optionalContentConfigPromise = Promise.resolve(doc.ocFor(p));
    await page.render(params).promise;
  } else {
    const full = doc.pageSize(p);
    ctx.setTransform(scale, 0, 0, scale, -(clip?.x || 0) * scale, -(clip?.y || 0) * scale);
    drawPattern(ctx, p.pattern, full.w, full.h, { endless: p.grow, clip, at: p.fit, gap: 2.5 / scale });
  }
  await drawContent(ctx, doc, p, scale, { x: 0, y: 0, ...size });
  return c;
}

/** Anmerkungen des Ausschnitts r auf ctx (Pixel) ab (dx, dy) zeichnen; Textmarker multiplizieren */
async function drawContent(ctx, doc, p, scale, r, dx = 0, dy = 0) {
  for (const annots of stacks(p.annots)) await drawStack(ctx, doc, { ...p, annots }, scale, r, dx, dy);
}

async function drawStack(ctx, doc, p, scale, r, dx, dy) {
  const min = minWidth(scale); // in kleinen Vorschaubildern bleiben dünne Striche sichtbar
  const c = { width: Math.ceil(r.w * scale), height: Math.ceil(r.h * scale) };
  await waitImages(doc, p);
  const hl = document.createElement('canvas');
  hl.width = c.width; hl.height = c.height;
  const hctx = hl.getContext('2d');
  hctx.setTransform(scale, 0, 0, scale, -r.x * scale, -r.y * scale);
  const ink = document.createElement('canvas');
  ink.width = c.width; ink.height = c.height;
  const ictx = ink.getContext('2d');
  ictx.setTransform(scale, 0, 0, scale, -r.x * scale, -r.y * scale);
  drawPageAnnots(ictx, hctx, { annots: p.annots.filter((a) => layerOf(a) < 3) }, doc, { min });
  await drawObjects(ictx, p, scale, r);
  drawPageAnnots(ictx, null, { annots: p.annots.filter((a) => layerOf(a) === 3) }, doc, { min });
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'multiply';
  ctx.drawImage(hl, dx, dy);
  ctx.globalCompositeOperation = 'source-over';
  ctx.drawImage(ink, dx, dy);
}

/** Bilder fürs Drucken: je Seite eines, endlose Seiten auf A4-Blätter verteilt */
async function* printImages(doc, p, scale) {
  if (!p.grow) { yield await renderFullPage(doc, p, scale); return; }
  p = fittedPage(p);
  for (const s of sheetsFor(p, PAPER.A4)) {
    const c = document.createElement('canvas'), k = s.k * scale;
    c.width = Math.ceil(s.w * k); c.height = Math.ceil(s.h * k);
    const ctx = c.getContext('2d');
    ctx.setTransform(k, 0, 0, k, -s.x * k, -s.y * k);
    drawPattern(ctx, p.pattern, s.w, s.h, { endless: true, clip: s, at: p.fit, gap: SHEET_GAP / s.k });
    for (const r of s.runs) { const q = r.whole ? s : s.clip; await drawContent(ctx, doc, { ...p, annots: r.annots }, k, q, (q.x - s.x) * k, (q.y - s.y) * k); }
    yield c;
  }
}

export async function printDoc(doc, pageIndices, onProgress) {
  const root = document.getElementById('print-root');
  root.innerHTML = '';
  const urls = [];
  for (let k = 0; k < pageIndices.length; k++) {
    onProgress?.(k, pageIndices.length);
    for await (const c of printImages(doc, doc.pages[pageIndices[k]], 3)) {
      const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.92));
      const url = URL.createObjectURL(blob);
      urls.push(url);
      const img = new Image();
      img.src = url;
      root.append(img);
    }
  }
  await Promise.all([...root.querySelectorAll('img')].map((im) => im.decode().catch(() => {})));
  window.print();
  setTimeout(() => { root.innerHTML = ''; urls.forEach(URL.revokeObjectURL); }, 1000);
}
