// Dokument-Modell: eine geöffnete PDF bzw. ein Notizbuch (ein Tab).
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { uid } from './util.js';
import { cleanCuts } from './draw.js';
import { fitBox, shiftAnnot } from './endless.js';
import { t } from './i18n.js';
import { checkAnnots, checkAssets, checkEndless } from './sicher.js';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export const OCG_NAME = 'Inkora-Anmerkungen';
export const DATA_FILE = 'inkora-anmerkungen.json';
export const PROTECTED = 'Diese PDF ist geschützt (Kopier- oder Druckschutz). Inkora kann sie anzeigen, aber nicht speichern.';

/** Grenzen für absichtlich kaputte Dateien, normale PDFs liegen weit darunter. layerTime: ms für die Ebenenliste */
export const LIMITS = { pages: 50000, attachments: 2000, attachmentBytes: 1e9, layerTime: 2500, imagePixels: 3e8 };
/** Steuerzeichen und unsichtbare Zeichen weg: sie können aus „…fdp.exe“ scheinbar „…exe.pdf“ machen */
const cleanName = (n) => String(n ?? '').replace(/[\p{Cc}\p{Cf}]/gu, '').trim() || 'Anhang';

export const PAPER = {
  A4: [595.28, 841.89],
  A5: [419.53, 595.28],
  Letter: [612, 792],
  A3: [841.89, 1190.55],
};

/** Auswahl „Größe neuer leerer Seiten“ (Einstellungen + Seite-+-Menü) */
export const PAGE_SIZES = { match: 'Wie benachbarte Seite (Folie)', A4P: 'A4 hochkant', A4L: 'A4 quer', A5P: 'A5 hochkant', A5L: 'A5 quer', A3P: 'A3 hochkant', A3L: 'A3 quer', LetterP: 'Letter hochkant', LetterL: 'Letter quer', custom: 'Eigene Maße …' };

export class Doc {
  constructor({ name, path = null, bytes = null }) {
    this.id = uid();
    this.name = name;
    this.path = path;
    this.bytes = bytes; // Original-PDF (unverändert)
    this.sources = new Map(); // srcId -> {id, bytes, pdf, ocConfig}  (mehrere PDFs in einem Dokument)
    this.pages = [];
    this.assets = {}; // id -> dataURL (Bilder)
    this.bookmarks = []; // [{id, title, pageId}]
    this.attachments = []; // eigene Anhänge [{name, data(Uint8Array)}]
    this.undoStack = [];
    this.redoStack = [];
    this.dirty = false;
    this.lost = 0; // unlesbare Anhänge
    this.locked = false; // geschützte PDF: nur ansehen, speichern geht nicht
    this.outline = null;
    this.listeners = new Set();
  }

  /** Hauptquelle (für Gliederung/Anhänge) */
  get pdf() { return this.sources.get('main')?.pdf || null; }
  get ocConfig() { return this.sources.get('main')?.ocConfig || null; }
  pdfFor(p) { return this.sources.get(p.src || 'main')?.pdf; }
  ocFor(p) { return this.sources.get(p.src || 'main')?.ocConfig || null; }

  static async open(file, opts) {
    const d = new Doc(file);
    await d.load(opts);
    return d;
  }

  /** paper: Name aus PAPER oder [Breite, Höhe] in pt; grow: endlose Seite */
  static blank(pattern = 'lined', paper = 'A4', count = 1, landscape = false, grow = false) {
    const d = new Doc({ name: t('Neues Notizbuch') });
    let [w, h] = Array.isArray(paper) ? paper : PAPER[paper] || PAPER.A4;
    if (landscape) [w, h] = [h, w];
    for (let i = 0; i < count; i++) d.pages.push(Doc.blankPage(pattern, w, h, grow));
    return d;
  }

  /** grow: endlose Seite; x/y (linke obere Ecke) und w/h wachsen dann in der Ansicht mit, base ist die Mindestgröße beim Speichern */
  static blankPage(pattern, w = PAPER.A4[0], h = PAPER.A4[1], grow = false) {
    return { id: uid(), kind: 'blank', pattern, w, h, rot: 0, annots: [], ...(grow ? { grow: true, base: [w, h] } : {}) };
  }

  /** Lädt eine PDF als Quelle und liefert {src, pages, data}. signal bricht ab.
   *  Jede PDF bekommt ihren eigenen Hintergrundprozess: rechnet er sich an einer kaputten Datei fest, lässt er sich nur so beenden */
  static async loadSource(bytes, id = uid(), { signal } = {}) {
    const worker = new pdfjs.PDFWorker({ verbosity: pdfjs.VerbosityLevel.ERRORS }); // Warnungen zu kaputten Dateien können Millionen sein
    let abort;
    const stopped = new Promise((_, no) => { abort = () => no(new Error('Öffnen abgebrochen')); });
    if (signal?.aborted) abort();
    signal?.addEventListener('abort', abort);
    try { return await Promise.race([Doc.readSource(bytes, id, worker), stopped]); }
    catch (e) { worker.destroy(); throw e; }
    finally { signal?.removeEventListener('abort', abort); }
  }

  static async readSource(bytes, id, worker) {
    const pdf = await pdfjs.getDocument({
      worker,
      verbosity: pdfjs.VerbosityLevel.ERRORS,
      maxImageSize: LIMITS.imagePixels,
      data: bytes.slice(),
      cMapUrl: '/pdfjs/cmaps/',
      cMapPacked: true,
      standardFontDataUrl: '/pdfjs/standard_fonts/',
      wasmUrl: '/pdfjs/wasm/',
      iccUrl: '/pdfjs/iccs/',
      isEvalSupported: false,
    }).promise;
    if (pdf.numPages > LIMITS.pages) throw new Error('Diese PDF hat zu viele Seiten.');
    const src = { id, bytes, pdf, worker, ocConfig: null, own: false, regen: [], locked: !!(await pdf.getMetadata().catch(() => null))?.info?.EncryptFilterName };

    let hidden = null; // Anzeige ohne die eigene Ebene (aus früherem Speichern)
    let late;
    const layers = pdf.getOptionalContentConfig().catch(() => null); // null: PDF ohne Ebenen
    const cfg = await Promise.race([layers, new Promise((r) => { late = setTimeout(r, LIMITS.layerTime, 'hängt'); })]);
    clearTimeout(late);
    if (cfg === 'hängt') throw new Error('Diese PDF ist beschädigt und lässt sich nicht öffnen.');
    if (cfg) {
      let found = false;
      for (const [gid, group] of cfg) {
        if (group?.name === OCG_NAME) { cfg.setVisibility(gid, false); found = true; }
      }
      if (found) hidden = cfg;
    }

    const n = pdf.numPages;
    const pages = new Array(n), units = new Map();
    const batch = 32;
    for (let s = 0; s < n; s += batch) {
      await Promise.all(Array.from({ length: Math.min(batch, n - s) }, async (_, k) => {
        const i = s + k;
        const p = await pdf.getPage(i + 1);
        pages[i] = { id: uid(), kind: 'pdf', src: id, index: i, baseRot: p.rotate, view: [...p.view], rot: 0, annots: [] };
        if (p.userUnit > 1) units.set(i, p.userUnit);
      }));
    }

    // Gespeicherte, bearbeitbare Anmerkungen + andere Anhänge
    let data = null, lost = 0, size = 0;
    const attachments = [], tooMuch = new Error('Diese PDF enthält zu viele oder zu große Anhänge.');
    try {
      // PDF.js ≥ 6: Map mit Metadaten, Inhalt wird separat (lazy) geholt
      const att = await pdf.getAttachments();
      const entries = att instanceof Map ? [...att.entries()] : Object.entries(att || {});
      if (entries.length > LIMITS.attachments) throw tooMuch;
      for (const [key, a] of entries) {
        let content = a.content;
        // ein kaputter Anhang darf die anderen und die Anmerkungen nicht mitreißen
        try { if (!content && pdf.getAttachmentContent) content = await pdf.getAttachmentContent(key); } catch (e) { console.warn('Anhang nicht lesbar', a.filename, e); }
        if (!content) { lost++; continue; }
        if ((size += content.length) > LIMITS.attachmentBytes) throw tooMuch;
        if (a.filename === DATA_FILE) data = JSON.parse(new TextDecoder().decode(content));
        else attachments.push({ name: cleanName(a.filename), data: content });
      }
    } catch (e) {
      if (e === tooMuch) throw e;
      console.warn('Anhänge nicht lesbar', e);
    }
    if (data && typeof data === 'object') {
      const assets = (data.assets = checkAssets(data.assets));
      // Die Anmerkungen kommen aus dem JSON: Ebene nicht anzeigen und beim Speichern ersetzen. Ohne JSON (flacher Export) ist sie der Inhalt und bleibt
      src.own = true;
      src.ocConfig = hidden;
      for (const [i, sp] of (Array.isArray(data.pages) ? data.pages : []).entries()) {
        if (!pages[i] || !Array.isArray(sp?.annots)) continue;
        let annots = checkAnnots(sp.annots, (id) => Object.hasOwn(assets, id));
        const e = checkEndless(sp.endless);
        if (e && (await sameEndless(pdf, i, pages[i], e, units.get(i) || 1))) {
          // endlose Seite wächst weiter: Hintergrund wird neu gezeichnet, die gespeicherte PDF-Seite beim nächsten Speichern ersetzt
          const { x, y } = e; // links/oberhalb des Anfangs Geschriebenes liegt wieder im Negativen
          pages[i] = { ...Doc.blankPage(e.pattern, e.w, e.h, true), base: e.base, x, y };
          src.regen.push(i);
          annots = annots.map((a) => shiftAnnot(a, x, y));
        }
        pages[i].annots = cleanCuts(annots, uid); // ältere Dateien: Unsichtbares weg, Radierspuren verkleinern
      }
    } else data = null;
    return { src, pages, data, attachments, lost };
  }

  async load(opts) {
    const { src, pages, data, attachments, lost } = await Doc.loadSource(this.bytes, 'main', opts);
    this.sources.set('main', src);
    this.locked = src.locked;
    this.lost = lost;
    this.pages = pages;
    this.attachments = attachments;
    if (data) {
      this.assets = data.assets;
      // Lesezeichen verweisen auf Seitenindex
      this.bookmarks = (Array.isArray(data.bookmarks) ? data.bookmarks : []).filter((b) => Object.hasOwn(pages, b?.page)).map((b) => ({ id: uid(), title: String(b.title ?? ''), pageId: pages[b.page].id }));
    }
  }

  /** Weitere PDF ins Dokument laden (Seiten werden nicht eingefügt) */
  async addPdf(bytes) {
    const { src, pages, data } = await Doc.loadSource(bytes);
    if (src.locked) { closeSource(src); throw new Error('Geschützte PDFs (Kopier- oder Druckschutz) lassen sich nicht einfügen.'); }
    this.sources.set(src.id, src);
    this.adoptAssets(pages, data?.assets);
    return pages;
  }

  /** Quelle wieder vergessen, von der keine Seite übernommen wurde */
  dropSource(id) { const s = this.sources.get(id); if (s) { this.sources.delete(id); closeSource(s); } }

  /** Bilder dieser Seiten aus from übernehmen, unter neuen Nummern: gleiche ersetzten sonst vorhandene Bilder */
  adoptAssets(pages, from = {}) {
    const ids = new Map();
    for (const p of pages) for (const a of p.annots) {
      if (!a.asset || !Object.hasOwn(from, a.asset)) continue;
      if (!ids.has(a.asset)) { const id = uid(); ids.set(a.asset, id); this.assets[id] = from[a.asset]; }
      a.asset = ids.get(a.asset);
    }
  }

  /** Größe der Seite in pt (inkl. Drehung) */
  pageSize(p) {
    if (p.kind === 'blank') {
      return p.rot % 180 ? { w: p.h, h: p.w } : { w: p.w, h: p.h };
    }
    const r = (p.baseRot + p.rot) % 180;
    const w = p.view[2] - p.view[0], h = p.view[3] - p.view[1];
    return r ? { w: h, h: w } : { w, h };
  }

  /** Größe ohne den leeren Vorrat einer endlosen Seite – was gespeichert und exportiert wird */
  fitSize(p) { const { w, h } = this.fitBox(p); return { w, h }; }
  /** … samt Lage der linken oberen Ecke (bei endlosen Seiten auch negativ) */
  fitBox(p) { return p.grow ? fitBox(p) : { x: 0, y: 0, ...this.pageSize(p) }; }

  /** Textstücke der PDF-Seite mit Rechteck in Ansichtskoordinaten (pt, Drehung berücksichtigt) */
  async textItems(p) {
    if (p.kind !== 'pdf') return [];
    const rot = this.totalRotation(p);
    const key = (p.src || 'main') + ':' + p.index + ':' + rot;
    this._text ??= new Map();
    if (this._text.has(key)) return this._text.get(key);
    const page = await this.pdfFor(p).getPage(p.index + 1);
    const vp = page.getViewport({ scale: 1 / page.userUnit, rotation: rot }); // Seitengröße rechnet überall ohne UserUnit
    const tc = await page.getTextContent();
    const out = [];
    for (const it of tc.items) {
      if (!it.str) continue;
      const [a, b, c, d, e, f] = it.transform;
      const L = Math.hypot(a, b) || 1, H = Math.hypot(c, d) || it.height || 10;
      const ux = a / L, uy = b / L, vx = -uy, vy = ux;
      const w = it.width || L * it.str.length * 0.5;
      const corners = [[0, -0.22], [w, -0.22], [w, 0.9], [0, 0.9]].map(([s, t]) => vp.convertToViewportPoint(e + ux * s + vx * t * H, f + uy * s + vy * t * H));
      const xs = corners.map((q) => q[0]), ys = corners.map((q) => q[1]);
      const x = Math.min(...xs), y = Math.min(...ys);
      // Leserichtung in der Ansicht (für Teilauswahl einzelner Zeichen)
      const [p0, p1] = [corners[0], corners[1]];
      out.push({ str: it.str, eol: it.hasEOL, x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y, dir: Math.abs(p1[0] - p0[0]) >= Math.abs(p1[1] - p0[1]) ? 'h' : 'v' });
    }
    this._text.set(key, out);
    return out;
  }

  totalRotation(p) {
    return ((p.kind === 'pdf' ? p.baseRot : 0) + p.rot) % 360;
  }

  pageById(id) { return this.pages.find((p) => p.id === id); }
  pageIndex(id) { return this.pages.findIndex((p) => p.id === id); }

  /* ---------- Rückgängig / Wiederholen ---------- */
  snapshot() {
    return JSON.stringify(this.pages);
  }
  /** Vor jeder Änderung aufrufen */
  checkpoint() {
    this.undoStack.push(this.snapshot());
    if (this.undoStack.length > 200) this.undoStack.shift();
    this.redoStack.length = 0;
    this.markDirty();
  }
  /** Checkpoint mit vorher gespeichertem Zustand (z. B. Textbearbeitung) */
  pushUndo(snap) {
    this.undoStack.push(snap);
    this.redoStack.length = 0;
    this.markDirty();
  }
  undo() {
    if (!this.undoStack.length) return false;
    this.redoStack.push(this.snapshot());
    this.pages = JSON.parse(this.undoStack.pop());
    this.markDirty();
    return true;
  }
  redo() {
    if (!this.redoStack.length) return false;
    this.undoStack.push(this.snapshot());
    this.pages = JSON.parse(this.redoStack.pop());
    this.markDirty();
    return true;
  }
  markDirty(v = true) {
    if (v) this.rev = (this.rev || 0) + 1;
    this.dirty = v;
    for (const l of this.listeners) l();
  }

  async getOutline() {
    if (this.outline !== null) return this.outline;
    this.outline = this.pdf ? (await this.pdf.getOutline()) || [] : [];
    return this.outline;
  }

  /** Model-Seitenindex zu einem Outline-Ziel */
  async destToPageIndex(dest) {
    if (!this.pdf) return -1;
    try {
      const d = typeof dest === 'string' ? await this.pdf.getDestination(dest) : dest;
      if (!d) return -1;
      const idx = typeof d[0] === 'object' ? await this.pdf.getPageIndex(d[0]) : d[0];
      return this.pages.findIndex((p) => p.kind === 'pdf' && (p.src || 'main') === 'main' && p.index === idx);
    } catch {
      return -1;
    }
  }

  destroy() {
    this.sources.forEach(closeSource);
  }
}

/** Erst PDF.js aufräumen lassen (Schriften …), dann den Hintergrundprozess beenden, auch wenn er nicht mehr antwortet */
function closeSource(s) {
  const done = Promise.resolve((s.pdf?.loadingTask || s.pdf)?.destroy?.()).catch(() => {}); // PDF.js 6: nur noch über loadingTask
  Promise.race([done, new Promise((r) => setTimeout(r, 3000))]).then(() => s.worker?.destroy());
}

/** Ist die gespeicherte PDF-Seite noch die von Inkora? In einem anderen Programm gedreht, beschnitten oder
 *  kommentiert: dann als normale PDF-Seite behandeln, damit nichts davon verloren geht */
async function sameEndless(pdf, i, p, e, unit) {
  if (p.baseRot || Math.abs(p.view[2] * unit - e.w) > 2 || Math.abs(p.view[3] * unit - e.h) > 2) return false;
  return !(await (await pdf.getPage(i + 1)).getAnnotations()).length;
}

export { pdfjs };
