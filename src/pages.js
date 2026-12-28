// Seitenverwaltung: einfügen, löschen, drehen, verschieben, duplizieren.
import { uid, menu, toast, h, modal } from './util.js';
import * as platform from './platform.js';
import { fileWord, t as tr } from './i18n.js';
import { buildPdf, renderFullPage } from './export.js';
import { Doc, PAPER, PAGE_SIZES, PROTECTED } from './doc.js';
import { endlessSplit } from './features.js';
import { shiftAnnot, thumbBox } from './endless.js';

const MM = 72 / 25.4;
/** Größe neuer leerer Seiten laut Einstellung; null = wie die benachbarte Seite */
export function newPageSize(s) {
  const k = s.newPageSize || 'match';
  if (k === 'match') return null;
  if (k === 'custom') return [Math.max(20, +s.newPageW || 210) * MM, Math.max(20, +s.newPageH || 297) * MM];
  const [w, h] = PAPER[k.slice(0, -1)] || PAPER.A4;
  return k.endsWith('L') ? [h, w] : [w, h];
}
import { rotateAnnot90, patternLabel, patternKey, patternList } from './draw.js';
import { editPattern, managePatterns } from './patterns.js';

export class Pages {
  constructor(app) { this.app = app; }
  get doc() { return this.app.doc; }
  done(scrollTo) {
    this.app.afterPagesChanged();
    if (scrollTo != null) this.app.viewer.scrollToPage(scrollTo);
  }

  rotate(indices, deg = 90) {
    const doc = this.doc;
    if (!doc) return;
    doc.checkpoint();
    for (const i of indices) {
      const p = doc.pages[i];
      if (p.grow) { // endlose Seite: nur den Inhalt drehen, danach beginnt sie wieder bei (0, 0)
        for (let k = 0; k < deg / 90; k++) {
          const { x, y, w, h } = doc.fitBox(p);
          p.annots = p.annots.map((a) => shiftAnnot(a, -x, -y));
          for (const a of p.annots) rotateAnnot90(a, h);
          p.base = [p.base[1], p.base[0]];
          Object.assign(p, { x: 0, y: 0, w: h, h: w });
        }
        continue;
      }
      for (let k = 0; k < deg / 90; k++) {
        const { h } = doc.pageSize(p);
        for (const a of p.annots) rotateAnnot90(a, h);
        p.rot = (p.rot + 90) % 360;
      }
    }
    this.done();
  }

  insertBlank(at, pattern = this.app.settings.defaultPattern, grow = false) {
    const doc = this.doc;
    if (!doc) return;
    const ref = doc.pages[Math.min(at, doc.pages.length - 1)] || doc.pages[at - 1];
    let w = 595.28, hh = 841.89;
    const fixed = newPageSize(this.app.settings);
    if (fixed) [w, hh] = fixed;
    else if (ref) {
      const s = ref.grow ? { w: ref.base[0], h: ref.base[1] } : doc.pageSize(ref);
      w = s.w; hh = s.h;
    }
    // „Wie vorherige Seite“: Muster der Seite davor übernehmen (PDF-Seite → leer)
    if (pattern === 'same') pattern = doc.pages[at - 1]?.pattern || doc.pages[at]?.pattern || 'blank';
    doc.checkpoint();
    doc.pages.splice(at, 0, Doc.blankPage(pattern, w, hh, grow));
    this.done(at);
  }

  duplicate(i) {
    const doc = this.doc;
    doc.checkpoint();
    const copy = structuredClone(doc.pages[i]);
    copy.id = uid();
    copy.annots.forEach((a) => (a.id = uid()));
    doc.pages.splice(i + 1, 0, copy);
    this.done(i + 1);
  }

  remove(indices) {
    const doc = this.doc;
    if (!doc) return;
    if (indices.length >= doc.pages.length) {
      toast('Die letzte Seite kann nicht gelöscht werden.', true);
      return;
    }
    doc.checkpoint();
    const del = new Set(indices.map((i) => doc.pages[i].id));
    doc.pages = doc.pages.filter((p) => !del.has(p.id));
    this.done();
    toast(`${indices.length === 1 ? 'Seite' : indices.length + ' Seiten'} gelöscht – Strg+Z macht es rückgängig`);
  }

  /** to = Einfügeposition (vor dem Entfernen gezählt) */
  move(from, to) {
    const doc = this.doc;
    if (to === from || to === from + 1 || to < 0 || to > doc.pages.length) return;
    doc.checkpoint();
    const [p] = doc.pages.splice(from, 1);
    const dest = to > from ? to - 1 : to;
    doc.pages.splice(dest, 0, p);
    this.done(dest);
  }

  clearAnnots(i) {
    const doc = this.doc;
    if (!doc.pages[i].annots.length) return;
    doc.checkpoint();
    doc.pages[i].annots = [];
    this.done();
  }

  /** Seitenhintergrund (liniert, kariert …) nachträglich ändern – Geschriebenes bleibt, nur das Muster darunter wechselt */
  changePattern(i, x, y) {
    const doc = this.doc, p = doc?.pages[i];
    if (!p) return;
    if (p.kind !== 'blank') return toast('Den Hintergrund gibt es nur bei Notizbuch-Seiten, nicht bei PDF-Seiten.', true);
    if (x == null) { const r = document.querySelector('.thumb.current')?.getBoundingClientRect() || { left: 200, top: 200 }; x = r.left + 40; y = r.top + 40; }
    const set = (pages, k) => { doc.checkpoint(); for (const q of pages) q.pattern = k; this.done(); };
    const blanks = doc.pages.filter((q) => q.kind === 'blank');
    const cur = patternKey(p.pattern);
    menu(x, y, [
      ...patternList(this.app.settings).map((k) => ({ label: (cur === patternKey(k) ? '✓ ' : '') + patternLabel(k), onclick: () => set([p], k) })),
      '-',
      { label: 'Eigenen Hintergrund erstellen…', icon: 'Plus', onclick: async () => { const r = await editPattern(this.app, typeof p.pattern === 'object' ? p.pattern : null); if (r) set([p], r.pattern); } },
      { label: 'Hintergründe verwalten…', icon: 'Settings2', onclick: () => managePatterns(this.app) },
      ...(blanks.length > 1 ? ['-', { label: 'Alle Notizbuch-Seiten wie diese', icon: 'Files', onclick: () => set(blanks, p.pattern) }] : []),
    ]);
  }

  /** Seiten anderer PDFs an Position at einfügen (at = Länge → anhängen) */
  async insertPdf(at) {
    const doc = this.doc;
    if (!doc) return;
    const files = await platform.pickPdfs(false, this.app.startDir('open'));
    if (!files.length) return;
    let pos = at;
    doc.checkpoint();
    for (const f of files) {
      try {
        const pages = await doc.addPdf(f.bytes);
        doc.pages.splice(pos, 0, ...pages);
        pos += pages.length;
      } catch (e) {
        toast(`„${f.name}“ konnte nicht eingefügt werden: ${e.message || e}`, true, 5000);
      }
    }
    this.done(at);
    toast(`${pos - at} Seite(n) eingefügt`);
  }

  /** Einzelne Seiten einer anderen PDF auswählen und an Position at einfügen */
  async insertPdfPages(at) {
    const doc = this.doc;
    if (!doc) return toast('Bitte zuerst ein Dokument öffnen.', true);
    const [f] = await platform.pickPdfs(false, this.app.startDir('open'));
    if (!f) return;
    let pages;
    try { pages = await doc.addPdf(f.bytes); } catch (e) { return toast(`„${f.name}“ konnte nicht geöffnet werden: ${e.message || e}`, true, 5000); }
    const chosen = new Set();
    let last = null; // für Umschalt+Klick (Bereich)
    const count = h('span.pick-count');
    const tiles = pages.map((p, i) => h('button.pick-page', { type: 'button', title: `Seite ${i + 1}`, onclick: (e) => {
      const range = e.shiftKey && last != null ? [Math.min(last, i), Math.max(last, i)] : [i, i];
      const on = !chosen.has(i);
      for (let k = range[0]; k <= range[1]; k++) on ? chosen.add(k) : chosen.delete(k);
      last = i;
      sync();
    } }, h('div.pick-thumb'), h('span', {}, i + 1)));
    const sync = () => {
      tiles.forEach((t, i) => t.classList.toggle('on', chosen.has(i)));
      count.textContent = chosen.size ? `${chosen.size} von ${pages.length} Seiten ausgewählt` : 'Seiten anklicken (Umschalt+Klick = Bereich)';
    };
    const all = (on) => { chosen.clear(); if (on) pages.forEach((_, i) => chosen.add(i)); sync(); };
    sync();
    // Vorschaubilder nach und nach, solange der Dialog offen ist
    (async () => {
      for (let i = 0; i < pages.length; i++) {
        await new Promise((r) => requestAnimationFrame(r));
        if (!tiles[i].isConnected) return; // Dialog geschlossen
        try {
          const t = thumbBox(doc, pages[i]), c = await renderFullPage(doc, pages[i], (110 / t.w) * Math.min(2, devicePixelRatio || 1), t.clip);
          c.style.width = '100%';
          tiles[i].firstChild.append(c);
        } catch { /* Vorschau ist nur Hilfe */ }
      }
    })();
    const ok = await modal(`Seiten aus „${f.name}“ einfügen`, h('div.pick', {},
      h('div.pick-bar', {}, count, h('div.spacer'), h('button.btn', { onclick: () => all(true) }, 'Alle'), h('button.btn', { onclick: () => all(false) }, 'Keine')),
      h('div.pick-grid', {}, tiles)),
    [{ label: 'Abbrechen', value: false }, { label: `Nach Seite ${at} einfügen`, value: true, primary: true }]);
    if (!ok || !chosen.size) {
      doc.sources.delete(pages[0]?.src); // nichts übernommen: Quelle wieder vergessen
      if (ok) toast('Keine Seite ausgewählt.', true);
      return;
    }
    doc.checkpoint();
    doc.pages.splice(at, 0, ...[...chosen].sort((a, b) => a - b).map((i) => pages[i]));
    this.done(at);
    toast(`${chosen.size} Seite(n) eingefügt`);
  }

  /** Seiten als neue PDF speichern */
  async extract(indices, flatten = false) {
    const doc = this.doc;
    if (!doc || !indices.length) return;
    if (doc.locked) return toast(PROTECTED, true, 6000);
    const set = this.app.settings;
    const name = doc.name.replace(/\.pdf$/i, '') + (set.exportNamePages !== false ? ` (${fileWord(indices.length > 1 ? 'Seiten' : 'Seite')} ${indices.map((i) => i + 1).join(', ')})` : '') + (flatten && set.exportNameFlat !== false ? ` (${fileWord('flach')})` : '') + '.pdf';
    const path = await platform.pickSavePath(name.length > 120 ? tr('Auszug') + '.pdf' : name, 'pdf', 'PDF-Dokument', this.app.startDir('export'));
    if (!path) return;
    try {
      await platform.saveBytes(path, await buildPdf(await extractDoc(doc, indices), { flatten, scale: this.app.settings.exportScale, split: endlessSplit(this.app), tiles: this.app.settings.endlessTiles }));
    } catch (e) { console.error(e); return toast('Speichern fehlgeschlagen: ' + (e.message || e), true, 6000); }
    toast(flatten ? 'Exportiert ✓' : 'Seiten extrahiert ✓');
  }

  copyPages(indices) {
    if (this.doc.locked) return toast('Geschützte PDFs (Kopier- oder Druckschutz) lassen sich nicht einfügen.', true, 6000);
    this.app.pageClipboard = { doc: this.doc, pages: structuredClone(indices.map((i) => this.doc.pages[i])) };
    toast(`${indices.length} Seite(n) kopiert`);
  }

  async pastePages(at) {
    const cb = this.app.pageClipboard;
    const doc = this.doc;
    if (!cb || !doc) return;
    const pages = structuredClone(cb.pages);
    if (cb.doc !== doc) {
      // PDF-Quellen der anderen Datei mitnehmen
      for (const p of pages) {
        if (p.kind !== 'pdf') continue;
        const s = p.src || 'main';
        const key = cb.doc.id + ':' + s;
        if (!doc.sources.has(key)) doc.sources.set(key, (await Doc.loadSource(cb.doc.sources.get(s).bytes, key)).src);
        p.src = key;
      }
      Object.assign(doc.assets, cb.doc.assets);
    }
    doc.checkpoint();
    for (const p of pages) { p.id = uid(); p.annots.forEach((a) => (a.id = uid())); }
    doc.pages.splice(at, 0, ...pages);
    this.done(at);
  }

  newPageMenu(x, y, at) {
    const s = this.app.settings;
    const def = s.defaultPattern;
    // Seitengröße direkt im Menü wählen (gilt für alle Einträge darunter)
    const num = (key, fb) => h('input.mini', { type: 'number', min: 20, max: 2000, value: s[key] || fb, style: { width: '58px' }, onchange: (e) => { s[key] = +e.target.value || fb; this.app.saveSettings(); }, onkeydown: (e) => e.stopPropagation() });
    const custom = h('div.menu-row', { hidden: s.newPageSize !== 'custom' }, 'B', num('newPageW', 210), '× H', num('newPageH', 297), 'mm');
    const sizeRow = h('div.menu-row', {}, 'Größe:', h('select.mini', { onchange: (e) => { s.newPageSize = e.target.value; this.app.saveSettings(); custom.hidden = s.newPageSize !== 'custom'; } },
      Object.entries(PAGE_SIZES).map(([v, t]) => h('option', { value: v, selected: (s.newPageSize || 'match') === v }, t))));
    menu(x, y, [
      sizeRow, custom, '-',
      { label: 'Neue Seite (Standard: ' + (def === 'same' ? 'wie vorherige' : patternLabel(def)) + ')', icon: 'FilePlus', onclick: () => this.insertBlank(at) },
      { label: 'Leere Seite am Ende anhängen', icon: 'FilePlus2', onclick: () => this.insertBlank(this.doc.pages.length) },
      { label: 'Endlose Seite einfügen (wächst beim Schreiben)', icon: 'Infinity', onclick: () => this.insertBlank(at, undefined, true) },
      '-',
      ...patternList(s).map((k) => ({ label: 'Neue Seite: ' + patternLabel(k), icon: 'FilePlus', onclick: () => this.insertBlank(at, k) })),
      '-',
      { label: 'PDF-Datei hier einfügen…', icon: 'FileInput', onclick: () => this.insertPdf(at) },
      { label: 'Einzelne Seiten aus PDF hier einfügen…', icon: 'FileSearch', onclick: () => this.insertPdfPages(at) },
      { label: 'PDF-Datei am Ende anhängen…', icon: 'FileStack', onclick: () => this.insertPdf(this.doc.pages.length) },
      { label: 'Kopierte Seiten einfügen', icon: 'ClipboardPaste', disabled: !this.app.pageClipboard, onclick: () => this.pastePages(at) },
    ]);
  }
}

/** Teil-Dokument aus den Seiten indices, zum Speichern. Das offene Dokument bleibt unverändert */
export async function extractDoc(doc, indices) {
  const sub = Object.create(Object.getPrototypeOf(doc)), assets = { ...doc.assets };
  // Zugeschnittene Bilder: der abgeschnittene Teil soll nicht unbemerkt mit weitergegeben werden
  const cropped = async (a) => {
    if (a.type !== 'image' || !a.crop) return a;
    const { crop, ...rest } = a, asset = uid();
    assets[asset] = await cropImage(doc.assets[a.asset], crop);
    return { ...rest, asset };
  };
  const pages = [];
  for (const i of indices) { const p = doc.pages[i]; pages.push(p.annots.some((a) => a.crop) ? { ...p, annots: await Promise.all(p.annots.map(cropped)) } : p); }
  return Object.assign(sub, doc, { pages, assets, attachments: [] }); // Lesezeichen der gewählten Seiten bleiben
}

/** Nur den Ausschnitt { x, y, w, h } (Anteile 0–1) eines Bildes als eigenes Bild */
async function cropImage(url, c) {
  const img = new Image();
  img.src = url;
  await img.decode();
  const W = img.naturalWidth, H = img.naturalHeight, x = Math.round(c.x * W), y = Math.round(c.y * H), cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round((c.x + c.w) * W) - x); cv.height = Math.max(1, Math.round((c.y + c.h) * H) - y);
  cv.getContext('2d').drawImage(img, -x, -y);
  return /^data:image\/jpe?g/i.test(url) ? cv.toDataURL('image/jpeg', 0.93) : cv.toDataURL('image/png');
}
