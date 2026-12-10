// Inkora – Hauptmodul
import { h, icon, iconBtn, menu, modal, toast, uid, clamp } from './util.js';
import * as platform from './platform.js';
import { Doc } from './doc.js';
import { Viewer } from './viewer.js';
import { Input, DRAW_TOOLS, TEXT_TOOLS, stampText } from './input.js';
import * as F from './features.js';
import { TextEditor } from './textedit.js';
import { Sidebar } from './sidebar.js';
import { Pages } from './pages.js';
import { buildPdf, printDoc } from './export.js';
import { loadSettings, storeSettings, applySettings, openSettings } from './settings.js';
import { bbox, unionBox, transformAnnot, measureStamp, PATTERNS } from './draw.js';

const TOOLS = [
  ['select', 'MousePointer2', 'Auswählen (V)', 'Auswahl'],
  ['hand', 'Hand', 'Verschieben (Leertaste halten)', 'Hand'],
  ['pen', 'PenLine', 'Stift (P)', 'Stift'],
  ['highlighter', 'Highlighter', 'Textmarker (H) – Umschalt = gerade', 'Marker'],
  ['eraser', 'Eraser', 'Radierer (E)', 'Radierer'],
  ['text', 'Type', 'Textfeld (T)', 'Text'],
  ['line', 'Minus', 'Linie (L)', 'Linie'],
  ['arrow', 'MoveUpRight', 'Pfeil (A)', 'Pfeil'],
  ['rect', 'Square', 'Rechteck (R)', 'Rechteck'],
  ['ellipse', 'Circle', 'Ellipse (O)', 'Ellipse'],
  ['note', 'StickyNote', 'Notiz (N)', 'Notiz'],
  ['stamp', 'Stamp', 'Stempel (S)', 'Stempel'],
  ['laser', 'Crosshair', 'Laserpointer (K)', 'Laser'],
];
// Zweite Reihe: seltener genutzte Werkzeuge
const TOOLS2 = [
  ['textmark', 'Baseline', 'Text markieren (M) – PDF-Text hervorheben, unterstreichen, durchstreichen', 'Markieren'],
  ['textselect', 'TextSelect', 'Text kopieren (X) – PDF-Text auswählen und in die Zwischenablage', 'Text kop.'],
  ['polygon', 'Pentagon', 'Polygon (G) – klicken, Doppelklick/Enter beendet', 'Polygon'],
  ['measure', 'Ruler', 'Bemaßung (D) – Länge in mm/cm', 'Maß'],
  ['lasso', 'Lasso', 'Lasso-Auswahl (Q)', 'Lasso'],
  ['snapshot', 'Camera', 'Schnappschuss (C) – Bereich als Bild kopieren', 'Foto'],
  ['zoom', 'ZoomIn', 'Lupe (Z) – Klick vergrößert, Alt+Klick verkleinert, Rahmen ziehen', 'Lupe'],
];
// Ein-/ausblendbare Gruppen der Werkzeugleiste (Einstellungen → Werkzeugleiste)
const RIBBON_GROUPS = [
  ['g:file', 'Datei (Öffnen, Speichern, Export, Drucken)'], ['g:undo', 'Rückgängig / Wiederholen'], ['image', 'Bild einfügen'],
  ['g:fav', 'Favoriten'], ['g:opts', 'Werkzeug-Optionen (Farben, Breiten)'], ['g:pages', 'Seiten (einfügen, drehen, löschen, Dokument)'],
  ['g:zoom', 'Zoom'], ['g:view', 'Ansicht (Seitenleiste, Ansicht, Präsentation)'],
];
const TOOL_KEYS = { v: 'select', p: 'pen', h: 'highlighter', e: 'eraser', t: 'text', l: 'line', a: 'arrow', r: 'rect', o: 'ellipse', n: 'note', s: 'stamp', k: 'laser', m: 'textmark', x: 'textselect', g: 'polygon', d: 'measure', q: 'lasso', c: 'snapshot', z: 'zoom' };
const WIDTHS = {
  pen: [0.8, 1.6, 3, 5.5], highlighter: [8, 14, 22, 34], eraser: [6, 14, 30, 60],
  line: [1, 2, 4, 7], arrow: [1, 2, 4, 7], rect: [1, 2, 4, 7], ellipse: [1, 2, 4, 7], polygon: [1, 2, 4, 7], measure: [0.6, 1, 1.6, 2.5],
};
// Weitere Stempel-Motive (zusätzlich zu den eigenen in den Einstellungen)
const STAMP_MOTIFS = [
  { text: '👍', color: '#2f9e44' }, { text: '👎', color: '#d32f2f' }, { text: '❗', color: '#d32f2f' }, { text: '⚠', color: '#f08c00' },
  { text: '☺', color: '#1971c2' }, { text: '♥', color: '#e64980' }, { text: '✎', color: '#495057' }, { text: '➜', color: '#1971c2' },
  { text: 'Vertraulich', color: '#d32f2f' }, { text: 'Kopie', color: '#868e96' }, { text: 'Bezahlt', color: '#2f9e44' }, { text: 'Abgelehnt', color: '#d32f2f' },
  { text: 'Datum: {datum}', color: '#1971c2' }, { text: '{datum} {zeit}', color: '#495057' },
];
const NOTE_COLORS = ['#ffd43b', '#a9e34b', '#74c0fc', '#faa2c1', '#ffa94d', '#d0bfff'];
const DEFAULT_TOOL_OPTS = {
  pen: { color: '#111111', width: 1.6, snap: '' },
  highlighter: { color: '#fff176', width: 14, snap: '' },
  textmark: { color: '#fff176', style: 'highlight' },
  polygon: { color: '#1971c2', width: 2, fill: false },
  measure: { color: '#e8590c', width: 1, scale: 1 },
  eraser: { width: 14, mode: 'stroke' },
  line: { color: '#d32f2f', width: 2 },
  arrow: { color: '#d32f2f', width: 2 },
  rect: { color: '#1971c2', width: 2, fill: false },
  ellipse: { color: '#1971c2', width: 2, fill: false },
  note: { color: '#ffd43b' },
  stamp: { text: '✔', color: '#2f9e44', size: 28 },
};

class App {
  constructor() {
    this.settings = loadSettings();
    this.docs = [];
    this.viewers = new Map();
    this.doc = null;
    this.viewer = null;
    this.tool = 'pen';
    this.toolOpts = this.loadToolOpts();
    this.clipboard = null;
    this.lastClick = null;
    this.toast = toast;
    this.catalog = { TOOLS, TOOLS2, RIBBON_GROUPS };
  }

  async init() {
    await applySettings(this.settings);
    this.workspace = document.getElementById('workspace');
    this.input = new Input(this);
    this.text = new TextEditor(this);
    this.pages = new Pages(this);
    this.sidebar = new Sidebar(this);
    this.laser = new Laser(document.getElementById('laser-canvas'), this.workspace);
    document.getElementById('tab-new').append(icon('Plus'));
    document.getElementById('tab-new').onclick = (e) => this.newMenu(e.currentTarget);
    document.getElementById('btn-settings').append(icon('Palette'));
    document.getElementById('btn-settings').onclick = () => openSettings(this);
    document.getElementById('btn-prefs').append(icon('Settings'));
    document.getElementById('btn-prefs').onclick = () => openSettings(this, 'Allgemein');
    this.showGuides = !!this.settings.guidesOnStart;
    this.bindRibbonDrag();
    this.buildRibbon();
    this.renderTabs();
    this.renderStart();
    this.bindKeys();
    this.bindDrop();
    document.addEventListener('paste', (e) => this.onPaste(e));
    window.__inkoraHasDirty = () => this.docs.some((d) => d.dirty);
    platform.onCloseRequested(() => this.confirmQuit());
    await platform.onOpenFiles((f) => this.openFile(f));
    for (const f of await platform.startupFiles()) await this.openFile(f);
    platform.setOpenMode(this.settings.openMode || 'tabs');
    import('./update.js').then((UP) => {
      UP.setAutostart(!!this.settings.autostart).catch(() => {});
      setTimeout(() => UP.autoUpdate(this, true), 4000); // nach dem Start, ohne ihn zu bremsen
      setInterval(() => UP.autoUpdate(this), 3600000); // läuft Inkora tagelang: stündlich schauen, ob die Prüfung fällig ist
    });
    this.setTool('pen');
    await F.offerRecovery(this);
    F.startRecovery(this);
  }

  /* ================= Dokumente & Tabs ================= */
  async openFile(f) {
    const existing = f.path && this.docs.find((d) => d.path === f.path);
    if (existing) return this.activate(existing);
    try {
      const doc = await Doc.open(f);
      this.addDoc(doc);
      if (f.path) this.addRecent(f.path, f.name);
    } catch (e) {
      console.error(e);
      toast(e?.name === 'PasswordException' ? 'Passwortgeschützte PDFs werden noch nicht unterstützt.' : 'Datei konnte nicht geöffnet werden: ' + (e.message || e), true, 5000);
    }
  }

  async openDialog() {
    for (const f of await platform.pickPdfs()) await this.openFile(f);
  }

  newNotebook(pattern = this.settings.defaultPattern) {
    const n = this.docs.filter((d) => !d.path && d.name.startsWith('Neues Notizbuch')).length;
    const doc = Doc.blank(pattern === 'same' ? 'lined' : pattern, 'A4', 1);
    if (n) doc.name += ' ' + (n + 1);
    this.addDoc(doc);
    this.setTool('pen');
  }

  addDoc(doc) {
    this.docs.push(doc);
    const v = new Viewer(this, doc);
    this.viewers.set(doc.id, v);
    this.input.attach(v);
    this.workspace.append(v.el);
    doc.listeners.add(() => this.onDocDirty(doc));
    this.activate(doc);
    requestAnimationFrame(() => {
      v.fitWidth();
      if (v.zoom > 1.6) v.setZoom(1.6);
    });
  }

  activate(doc) {
    if (this.viewer?.editing) this.text.finish();
    this.doc = doc;
    this.viewer = doc ? this.viewers.get(doc.id) : null;
    for (const v of this.viewers.values()) v.el.classList.toggle('active', v === this.viewer);
    this.renderTabs();
    this.renderStart();
    this.sidebar.refresh();
    this.updateStatus();
    this.updateToolClasses();
    this.updateUndo();
    platform.setWindowTitle(doc ? `${doc.name} – Inkora` : 'Inkora');
    this.viewer?.el.focus({ preventScroll: true });
  }

  async closeDoc(doc) {
    if (doc.dirty) {
      const r = await modal('Änderungen speichern?', h('p', {}, `„${doc.name}“ wurde geändert.`), [
        { label: 'Abbrechen', value: 'cancel' },
        { label: 'Nicht speichern', value: 'discard', danger: true },
        { label: 'Speichern', value: 'save', primary: true },
      ], { escValue: 'cancel' });
      if (r === 'cancel' || r == null) return false;
      if (r === 'save' && !(await this.save(doc))) return false;
    }
    F.clearRecovery(doc);
    const i = this.docs.indexOf(doc);
    this.docs.splice(i, 1);
    this.viewers.get(doc.id)?.destroy();
    this.viewers.delete(doc.id);
    doc.destroy();
    if (this.doc === doc) this.activate(this.docs[Math.min(i, this.docs.length - 1)] || null);
    else this.renderTabs();
    return true;
  }

  async confirmQuit() {
    const dirty = this.docs.filter((d) => d.dirty);
    if (!dirty.length) return true;
    const r = await modal('Ungespeicherte Änderungen', h('div', {}, h('p', {}, 'Diese Dokumente haben ungespeicherte Änderungen:'), h('ul', {}, dirty.map((d) => h('li', {}, d.name)))), [
      { label: 'Abbrechen', value: 'cancel' },
      { label: 'Verwerfen & beenden', value: 'discard', danger: true },
      { label: 'Alle speichern', value: 'save', primary: true },
    ], { escValue: 'cancel' });
    if (r === 'discard') { for (const d of dirty) await F.clearRecovery(d); return true; }
    if (r === 'save') {
      for (const d of dirty) if (!(await this.save(d))) return false;
      return true;
    }
    return false;
  }

  onDocDirty(doc) {
    this.scheduleAutosave(doc);
    clearTimeout(this.tabT);
    this.tabT = setTimeout(() => this.renderTabs(), 50);
    if (doc === this.doc) this.updateUndo();
  }

  /** Automatisch speichern (wie OneNote) – nur Dateien, die schon einen Speicherort haben */
  scheduleAutosave(doc) {
    clearTimeout(doc.autosaveT);
    const s = this.settings;
    if (!s.autosave || !doc.dirty || !doc.path || doc.path.startsWith('download:') || !platform.isTauri) return;
    doc.autosaveT = setTimeout(() => {
      if (!this.docs.includes(doc) || !doc.dirty) return;
      if (this.viewer?.editing || this.input.drag) return this.scheduleAutosave(doc); // nicht mitten in der Eingabe
      this.save(doc, false, false, true);
    }, (s.autosaveSeconds || 30) * 1000);
  }

  renderTabs() {
    const tabs = document.getElementById('tabs');
    tabs.innerHTML = '';
    for (const d of this.docs) {
      const close = iconBtn('X', 'Schließen (Strg+W)', (e) => { e.stopPropagation(); this.closeDoc(d); }, { small: true });
      close.classList.add('close');
      tabs.append(h('div.tab' + (d === this.doc ? '.active' : ''), {
        title: d.path || d.name,
        onclick: () => this.activate(d),
        onauxclick: (e) => { if (e.button === 1) this.closeDoc(d); },
      }, d.dirty ? h('span.dirty') : null, h('span.name', {}, d.name), close));
    }
  }

  renderStart() {
    const s = document.getElementById('start-screen');
    s.hidden = !!this.doc;
    if (this.doc) return;
    s.innerHTML = '';
    const recent = this.getRecent();
    const btn = (ic, title, sub, fn) => h('button.start-btn', { onclick: fn }, icon(ic), h('b', {}, title), h('small', {}, sub));
    s.append(h('div.start-card', {},
      h('h1', {}, 'Inkora'),
      h('div.sub', {}, 'PDFs mit Stift, Text und Tabellen bearbeiten – oder einfach Notizen machen.'),
      h('div.start-actions', {},
        btn('FolderOpen', 'PDF öffnen', 'Strg+O · oder hierher ziehen', () => this.openDialog()),
        btn('NotebookPen', 'Neues Notizbuch', 'Liniert, kariert, leer …', () => F.newNotebookDialog(this)),
        btn('Combine', 'Dateien zusammenfassen', 'Mehrere PDFs zu einer', () => F.mergeFiles(this)),
        btn('Palette', 'Design anpassen', 'Farben, Hintergrundbild, Größen', () => openSettings(this)),
      ),
      recent.length ? h('div.recent', {}, h('h3', {}, 'Zuletzt geöffnet'), recent.slice(0, 8).map((r) => h('div.list-item', {
        title: r.path,
        onclick: async () => {
          try { await this.openFile({ name: r.name, path: r.path, bytes: await platform.readFile(r.path) }); }
          catch { toast('Datei nicht gefunden: ' + r.path, true); this.removeRecent(r.path); this.renderStart(); }
        },
      }, icon('FileText'), ' ', r.name, h('small', {}, '  ' + r.path)))) : null,
    ));
    s.querySelectorAll('.list-item svg').forEach((svg) => { svg.style.width = '15px'; svg.style.height = '15px'; svg.style.verticalAlign = '-3px'; });
  }

  newMenu(anchor) {
    const r = anchor.getBoundingClientRect();
    menu(r.left, r.bottom + 4, [
      { label: 'PDF öffnen…', icon: 'FolderOpen', kbd: 'Strg+O', onclick: () => this.openDialog() },
      { label: 'Neues Notizbuch…', icon: 'FilePlus2', kbd: 'Strg+N', onclick: () => F.newNotebookDialog(this) },
      { label: 'Dateien zusammenfassen…', icon: 'Combine', onclick: () => F.mergeFiles(this) },
      '-',
      ...Object.entries(PATTERNS).map(([k, label]) => ({ label: 'Notizbuch: ' + label, icon: 'NotebookPen', onclick: () => this.newNotebook(k) })),
    ]);
  }

  getRecent() { try { return JSON.parse(localStorage.getItem('inkora.recent') || '[]'); } catch { return []; } }
  addRecent(path, name) {
    const r = this.getRecent().filter((x) => x.path !== path);
    r.unshift({ path, name, t: Date.now() });
    localStorage.setItem('inkora.recent', JSON.stringify(r.slice(0, 20)));
  }
  removeRecent(path) { localStorage.setItem('inkora.recent', JSON.stringify(this.getRecent().filter((x) => x.path !== path))); }

  /* ================= Speichern / Drucken ================= */
  async save(doc = this.doc, saveAs = false, flatten = false, quiet = false) {
    if (!doc) return false;
    if (this.viewer?.editing && !quiet) this.text.finish();
    let path = flatten ? null : doc.path;
    if (!path || saveAs) {
      const base = doc.name.replace(/\.pdf$/i, '') + (flatten ? ' (flach)' : '') + '.pdf';
      path = await platform.pickSavePath(base);
      if (!path) return false;
    }
    const status = document.getElementById('st-msg');
    const rev0 = doc.rev;
    try {
      status.textContent = 'Speichere …';
      const bytes = await buildPdf(doc, {
        flatten,
        scale: this.settings.exportScale,
        progress: (i, n) => { status.textContent = `Speichere … Seite ${i + 1}/${n}`; },
      });
      if (this.settings.backup && path === doc.path) await F.backupFile(path);
      await platform.saveBytes(path, bytes);
      if (!flatten) {
        F.clearRecovery(doc);
        if (!path.startsWith('download:')) {
          doc.path = path;
          doc.name = platform.baseName(path);
          this.addRecent(path, doc.name);
        }
        doc.markDirty(doc.rev !== rev0); // während des Speicherns geändert → bleibt ungespeichert
      }
      status.textContent = '';
      if (quiet) { status.textContent = 'Automatisch gespeichert ✓'; setTimeout(() => { if (status.textContent.startsWith('Automatisch')) status.textContent = ''; }, 3000); }
      else toast(flatten ? 'Exportiert ✓' : 'Gespeichert ✓');
      platform.setWindowTitle(`${doc.name} – Inkora`);
      this.renderTabs();
      return true;
    } catch (e) {
      console.error(e);
      status.textContent = '';
      toast('Speichern fehlgeschlagen: ' + (e.message || e), true, 6000);
      return false;
    }
  }

  async print() {
    const doc = this.doc;
    if (!doc) return;
    if (this.viewer.editing) this.text.finish();
    const from = h('input.mini', { type: 'number', min: 1, max: doc.pages.length, value: 1 });
    const to = h('input.mini', { type: 'number', min: 1, max: doc.pages.length, value: doc.pages.length });
    const which = h('select.mini', {}, h('option', { value: 'all' }, 'Alle Seiten'), h('option', { value: 'cur' }, 'Aktuelle Seite'), h('option', { value: 'range' }, 'Bereich'));
    const r = await modal('Drucken', h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' } }, which, 'von', from, 'bis', to), [
      { label: 'Abbrechen', value: false }, { label: 'Drucken…', value: true, primary: true },
    ], { enterValue: true });
    if (!r) return;
    let idx = doc.pages.map((_, i) => i);
    if (which.value === 'cur') idx = [this.viewer.current];
    if (which.value === 'range') idx = idx.filter((i) => i >= +from.value - 1 && i <= +to.value - 1);
    const st = document.getElementById('st-msg');
    await printDoc(doc, idx, (i, n) => { st.textContent = `Bereite Druck vor … ${i + 1}/${n}`; });
    st.textContent = '';
  }

  /* ================= Werkzeugleiste ================= */
  ribbonMenu(x, y) {
    const s = this.settings;
    const set = (v) => { s.toolbarAlign = v; this.saveSettings(); applySettings(s); };
    const chk = (on) => (on ? 'Check' : null);
    menu(x, y, [
      { label: 'Werkzeugleiste linksbündig', icon: chk((s.toolbarAlign || 'left') === 'left') || 'AlignLeft', onclick: () => set('left') },
      { label: 'Werkzeugleiste zentriert', icon: chk(s.toolbarAlign === 'center') || 'AlignCenter', onclick: () => set('center') },
      { label: 'Werkzeugleiste rechtsbündig', icon: chk(s.toolbarAlign === 'right') || 'AlignRight', onclick: () => set('right') },
      '-',
      { label: 'Beschriftungen unter den Icons', icon: chk(s.showLabels) || 'Tag', onclick: () => { s.showLabels = !s.showLabels; this.saveSettings(); applySettings(s); } },
      { label: 'Symbole anordnen (ziehen)…', icon: 'Move', onclick: () => this.setRibbonEdit(true) },
      { label: 'Anordnung zurücksetzen', icon: 'RotateCcw', disabled: !s.toolbarLayout, onclick: () => { s.toolbarLayout = null; this.saveSettings(); this.buildRibbon(); } },
      { label: 'Werkzeugleiste anpassen (ein-/ausblenden)…', icon: 'SlidersHorizontal', onclick: () => openSettings(this, 'Werkzeugleiste') },
    ]);
  }

  /* ---------- Werkzeugleisten: obere Leiste + Optionsleiste, frei anordenbar ---------- */
  /** Standard-Anordnung; '|' = Trennlinie. Optionen (Farben, Breiten) + Favoriten in der unteren Leiste. */
  defaultRibbonLayout() {
    return {
      top: ['file:open', 'file:save', 'file:export', 'file:print', '|', 'undo', 'redo', '|', ...TOOLS.map((t) => t[0]), 'image', '|', ...TOOLS2.map((t) => t[0]), '|',
        'page:add', 'page:rotate', 'page:del', 'page:doc', '|', 'zoom:out', 'zoom:label', 'zoom:in', 'zoom:width', 'zoom:page', '|', 'view:sidebar', 'view:menu', 'view:present'],
      sub: ['opts', '|', 'fav'],
    };
  }

  /** Gespeicherte Anordnung, ergänzt um neue / bereinigt um unbekannte Einträge */
  ribbonLayout(items) {
    const def = this.defaultRibbonLayout();
    const L = this.settings.toolbarLayout;
    if (!L?.top || !L?.sub) return def;
    const ok = (k) => k === '|' || items[k];
    const out = { top: L.top.filter(ok), sub: L.sub.filter(ok) };
    const seen = new Set([...out.top, ...out.sub]);
    for (const k of def.top) if (!seen.has(k)) out.top.push(k);
    for (const k of def.sub) if (!seen.has(k)) out.sub.push(k);
    return out;
  }

  ribbonItems() {
    const B = (ic, title, fn, label) => iconBtn(ic, title, fn, { label });
    const menuAt = (fn) => (e) => { const r = e.currentTarget.getBoundingClientRect(); fn(r.left, r.bottom + 4, e.currentTarget); };
    const it = {};
    const add = (k, g, el) => (it[k] = { g, el });
    add('file:open', 'g:file', B('FolderOpen', 'Öffnen (Strg+O)', () => this.openDialog(), 'Öffnen'));
    add('file:save', 'g:file', B('Save', 'Speichern (Strg+S)', () => this.save(), 'Speichern'));
    add('file:export', 'g:file', B('FileDown', 'Speichern unter / Exportieren', menuAt((x, y) => menu(x, y, [
      { label: 'Speichern unter…', icon: 'SaveAll', kbd: 'Strg+Umschalt+S', onclick: () => this.save(this.doc, true) },
      { label: 'Als flache PDF exportieren (zum Weitergeben)', icon: 'FileOutput', onclick: () => this.save(this.doc, true, true) },
    ])), 'Export'));
    add('file:print', 'g:file', B('Printer', 'Drucken (Strg+P)', () => this.print(), 'Drucken'));
    add('undo', 'g:undo', this.undoBtn);
    add('redo', 'g:undo', this.redoBtn);
    for (const t of [...TOOLS, ...TOOLS2]) add(t[0], t[0], this.toolBtns[t[0]]);
    add('image', 'image', B('ImagePlus', 'Bild einfügen', (e) => this.imageMenu(e.currentTarget), 'Bild'));
    add('page:add', 'g:pages', B('FilePlus', 'Seite einfügen', menuAt((x, y) => this.doc && this.pages.newPageMenu(x, y, this.viewer.current + 1)), 'Seite +'));
    add('page:rotate', 'g:pages', B('RotateCw', 'Aktuelle Seite drehen', () => this.doc && this.pages.rotate([this.viewer.current]), 'Drehen'));
    add('page:del', 'g:pages', B('FileX', 'Aktuelle Seite löschen', () => this.doc && this.pages.remove([this.viewer.current]), 'Seite −'));
    add('page:doc', 'g:pages', B('FileCog', 'Dokument: PDFs einfügen, extrahieren, Kopf-/Fußzeilen, Wasserzeichen, Seitenzahlen, Anhänge', (e) => this.docMenu(e.currentTarget), 'Dokument'));
    add('zoom:out', 'g:zoom', B('ZoomOut', 'Verkleinern (Strg −)', () => this.zoomBy(1 / 1.2)));
    add('zoom:label', 'g:zoom', this.zoomLabel);
    add('zoom:in', 'g:zoom', B('ZoomIn', 'Vergrößern (Strg +)', () => this.zoomBy(1.2)));
    add('zoom:width', 'g:zoom', B('MoveHorizontal', 'Seitenbreite (Strg+1)', () => this.viewer?.fitWidth(), 'Breite'));
    add('zoom:page', 'g:zoom', B('Maximize', 'Ganze Seite (Strg+0)', () => this.viewer?.fitPage(), 'Seite'));
    add('view:sidebar', 'g:view', B('PanelLeft', 'Seitenleiste (Strg+B)', () => this.sidebar.toggle(), 'Leiste'));
    add('view:menu', 'g:view', B('Eye', 'Ansicht: Seiten-Layout, Hilfslinien, Anmerkungen verstecken, Vollbild', (e) => this.viewMenu(e.currentTarget), 'Ansicht'));
    add('view:present', 'g:view', B('Presentation', 'Präsentation (F5)', () => this.present(true), 'Präsent.'));
    add('fav', 'g:fav', this.favGroup);
    add('opts', 'g:opts', this.optsGroup);
    return it;
  }

  buildRibbon() {
    const hid = new Set(this.settings.hiddenTools || []);
    const edit = !!this.ribbonEdit;
    this.undoBtn = iconBtn('Undo2', 'Rückgängig (Strg+Z)', () => this.undo(), { label: 'Zurück' });
    this.redoBtn = iconBtn('Redo2', 'Wiederholen (Strg+Y)', () => this.redo(), { label: 'Vor' });
    this.toolBtns = {};
    for (const [k, ic, title, label] of [...TOOLS, ...TOOLS2]) this.toolBtns[k] = iconBtn(ic, title, () => this.setTool(k), { label });
    this.favGroup = h('div.group.fav-group');
    this.optsGroup = h('div.group.opts-group');
    this.zoomLabel = h('span.zoom-label', { title: 'Zoom', onclick: (e) => this.zoomMenu(e.currentTarget) }, '100 %');
    const items = this.ribbonItems();
    const L = (this.layout = this.ribbonLayout(items));
    for (const [id, keys] of [['ribbon', L.top], ['subbar', L.sub]]) {
      const bar = document.getElementById(id);
      bar.innerHTML = '';
      keys.forEach((k, i) => {
        const x = k === '|' ? null : items[k];
        if (x && (hid.has(k) || hid.has(x.g))) return;
        const el = x ? x.el : h('div.sep');
        el.dataset.rk = k; el.dataset.ri = i; el.dataset.rb = id;
        bar.append(el);
      });
      if (!edit) { // doppelte / randständige Trennlinien weglassen
        let prevSep = true;
        for (const el of [...bar.children]) { const s = el.classList.contains('sep'); if (s && prevSep) el.remove(); prevSep = s; }
        if (bar.lastElementChild?.classList.contains('sep')) bar.lastElementChild.remove();
      }
    }
    const sub = document.getElementById('subbar');
    if (edit) {
      sub.append(h('div.ribbon-edit-bar', {},
        h('span', {}, 'Symbole ziehen – auch zwischen den Leisten'),
        h('button.btn', { onclick: () => { this.layout.top.push('|'); this.saveRibbonLayout(); } }, '+ Trennlinie'),
        h('button.btn', { onclick: () => { this.settings.toolbarLayout = null; this.saveSettings(); this.buildRibbon(); } }, 'Zurücksetzen'),
        h('button.btn.primary', { onclick: () => this.setRibbonEdit(false) }, 'Fertig')));
    }
    // Text-Formatleiste direkt hinter die Werkzeug-Optionen (keine eigene Leiste → Seiten springen nicht)
    const tb = this.text?.bar || document.getElementById('textbar'); // beim Neuaufbau der Leiste nicht verlieren
    if (this.optsGroup.isConnected) this.optsGroup.after(tb); else sub.prepend(tb);
    sub.hidden = !edit && !sub.querySelector('[data-rk]') && !sub.contains(tb);
    document.body.classList.toggle('ribbon-edit', edit);
    this.renderToolOpts();
    this.renderFavorites();
    for (const [k, b] of Object.entries(this.toolBtns)) b.classList.toggle('active', k === this.tool);
    this.updateStatus();
  }

  saveRibbonLayout() {
    this.settings.toolbarLayout = structuredClone(this.layout);
    this.saveSettings();
    this.buildRibbon();
  }

  setRibbonEdit(on) {
    this.ribbonEdit = on;
    this.buildRibbon();
    if (on) toast('Symbole mit der Maus oder dem Stift an die gewünschte Stelle ziehen. Trennlinie aus der Leiste ziehen = entfernen.');
  }

  /** Im Anordnen-Modus: Symbol greifen und an neue Stelle (auch andere Leiste) ziehen */
  bindRibbonDrag() {
    for (const id of ['ribbon', 'subbar']) {
      const bar = document.getElementById(id);
      // Leisten-Menü nur auf freier Fläche; auf Symbolen gilt deren eigener Rechtsklick (z. B. Favorit entfernen)
      bar.oncontextmenu = (e) => { e.preventDefault(); if (!e.target.closest('button, input, select, .width-dot, .zoom-label, .swatch')) this.ribbonMenu(e.clientX, e.clientY); };
      bar.addEventListener('click', (e) => { if (this.ribbonEdit && !e.target.closest('.ribbon-edit-bar')) { e.preventDefault(); e.stopPropagation(); } }, true);
      bar.addEventListener('pointerdown', (e) => {
        if (!this.ribbonEdit || e.button !== 0 || e.target.closest('.ribbon-edit-bar')) return;
        const el = e.target.closest('[data-rk]');
        if (!el) return;
        e.preventDefault(); e.stopPropagation();
        const from = { arr: el.dataset.rb === 'ribbon' ? 'top' : 'sub', i: +el.dataset.ri };
        const r0 = el.getBoundingClientRect();
        const ghost = el.cloneNode(true);
        ghost.classList.add('rk-ghost');
        Object.assign(ghost.style, { width: r0.width + 'px', height: r0.height + 'px' });
        document.body.append(ghost);
        el.classList.add('rk-dragging');
        const mark = h('div.rk-mark');
        let target = null;
        const move = (ev) => {
          ghost.style.left = ev.clientX - r0.width / 2 + 'px';
          ghost.style.top = ev.clientY - r0.height / 2 + 'px';
          const b = document.elementsFromPoint(ev.clientX, ev.clientY).find((n) => n.id === 'ribbon' || n.id === 'subbar');
          if (!b) { mark.remove(); target = null; return; }
          const arr = b.id === 'ribbon' ? 'top' : 'sub';
          let before = null;
          for (const k of b.querySelectorAll(':scope > [data-rk]')) {
            if (k === el) continue;
            const r = k.getBoundingClientRect();
            if (ev.clientY < r.top || (ev.clientY <= r.bottom && ev.clientX < r.left + r.width / 2)) { before = k; break; }
          }
          target = { arr, i: before ? +before.dataset.ri : this.layout[arr].length };
          if (before) { if (mark.nextSibling !== before) b.insertBefore(mark, before); }
          else if (mark.parentNode !== b || mark.nextElementSibling?.matches('[data-rk]')) b.insertBefore(mark, b.querySelector(':scope > .ribbon-edit-bar'));
        };
        const up = () => {
          window.removeEventListener('pointermove', move);
          ghost.remove(); mark.remove(); el.classList.remove('rk-dragging');
          const src = this.layout[from.arr];
          const key = src[from.i];
          if (!target) { if (key === '|') { src.splice(from.i, 1); this.saveRibbonLayout(); } return; }
          const dst = this.layout[target.arr];
          let ti = target.i;
          if (src === dst && ti > from.i) ti--;
          src.splice(from.i, 1);
          dst.splice(ti, 0, key);
          this.saveRibbonLayout();
        };
        move(e);
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up, { once: true });
      }, true);
    }
  }

  /* ================= Menüs: Bild, Dokument, Ansicht ================= */
  imageMenu(anchor) {
    const r = anchor.getBoundingClientRect();
    menu(r.left, r.bottom + 4, [
      { label: 'Aus Datei…', icon: 'FolderOpen', onclick: () => this.insertImage() },
      { label: 'Von Kamera…', icon: 'Webcam', onclick: () => F.cameraDialog(this) },
      { label: 'Letzten Schnappschuss einfügen', icon: 'Camera', disabled: !this.snapshotData, onclick: () => this.insertImage(this.snapshotData) },
    ]);
  }

  docMenu(anchor) {
    const r = anchor.getBoundingClientRect();
    const doc = this.doc, P = this.pages;
    if (!doc) return toast('Bitte zuerst ein Dokument öffnen.', true);
    const cur = this.viewer.current;
    const all = doc.pages.map((_, i) => i);
    menu(r.left, r.bottom + 4, [
      { label: 'PDF-Datei nach dieser Seite einfügen…', icon: 'FileInput', onclick: () => P.insertPdf(cur + 1) },
      { label: 'PDF-Datei am Ende anhängen…', icon: 'FileStack', onclick: () => P.insertPdf(doc.pages.length) },
      { label: 'Seiten extrahieren…', icon: 'FileOutput', onclick: () => F.extractDialog(this) },
      { label: 'Seite kopieren', icon: 'Copy', onclick: () => P.copyPages([cur]) },
      { label: 'Kopierte Seiten einfügen', icon: 'ClipboardPaste', disabled: !this.pageClipboard, onclick: () => P.pastePages(cur + 1) },
      '-',
      { label: 'Alle Seiten nach rechts drehen', icon: 'RotateCw', onclick: () => P.rotate(all, 90) },
      { label: 'Alle Seiten nach links drehen', icon: 'RotateCcw', onclick: () => P.rotate(all, 270) },
      { label: 'Alle Seiten um 180° drehen', icon: 'RefreshCw', onclick: () => P.rotate(all, 180) },
      '-',
      { label: 'Kopf- & Fußzeilen…', icon: 'PanelTop', onclick: () => F.headerFooterDialog(this, 'header') },
      { label: 'Seitenzahlen…', icon: 'ListOrdered', onclick: () => F.headerFooterDialog(this, 'pagenum') },
      { label: 'Wasserzeichen…', icon: 'Droplets', onclick: () => F.watermarkDialog(this) },
      '-',
      { label: 'Lesezeichen für diese Seite', icon: 'BookmarkPlus', kbd: 'Strg+Umschalt+B', onclick: () => this.sidebar.addBookmark() },
      { label: 'Datei als Anhang hinzufügen…', icon: 'Paperclip', onclick: () => F.addAttachment(this) },
      '-',
      { label: 'Alle Anmerkungen entfernen', icon: 'Eraser', onclick: () => this.removeAllAnnots() },
    ]);
  }

  async removeAllAnnots() {
    const doc = this.doc;
    const n = doc.pages.reduce((s, p) => s + p.annots.length, 0);
    if (!n) return toast('Keine Anmerkungen vorhanden');
    if (!(await modal('Alle Anmerkungen entfernen?', h('p', {}, `${n} Anmerkungen auf allen Seiten werden entfernt. Strg+Z macht es rückgängig.`), [{ label: 'Abbrechen', value: false }, { label: 'Entfernen', value: true, danger: true }]))) return;
    doc.checkpoint();
    for (const p of doc.pages) p.annots = [];
    this.afterPagesChanged();
  }

  viewMenu(anchor) {
    const r = anchor.getBoundingClientRect();
    const s = this.settings;
    const chk = (on) => (on ? 'Check' : null);
    menu(r.left, r.bottom + 4, [
      { label: 'Eine Seite (fortlaufend)', icon: chk(s.layout === 'single'), kbd: 'Strg+2', onclick: () => this.setLayout('single') },
      { label: 'Zwei Seiten', icon: chk(s.layout === 'two'), kbd: 'Strg+3', onclick: () => this.setLayout('two') },
      { label: 'Zwei Seiten, Titelseite separat', icon: chk(s.layout === 'cover'), kbd: 'Strg+4', onclick: () => this.setLayout('cover') },
      '-',
      { label: 'Hilfslinien', icon: chk(this.showGuides), kbd: 'Strg+H', onclick: () => this.toggleView('showGuides') },
      { label: 'Hilfslinien-Abstand & Farbe…', icon: 'Grid3x3', onclick: () => openSettings(this, 'Hilfslinien') },
      { label: 'Anmerkungen verstecken', icon: chk(this.hideAnnots), kbd: 'Strg+Umschalt+H', onclick: () => this.toggleView('hideAnnots') },
      '-',
      { label: 'Vollbild', icon: 'Fullscreen', kbd: 'F11', onclick: () => this.toggleFullscreen() },
      { label: 'Präsentation', icon: 'Presentation', kbd: 'F5', onclick: () => this.present(true) },
    ]);
  }

  setLayout(l) {
    this.settings.layout = l;
    this.saveSettings();
    for (const v of this.viewers.values()) v.applyView();
    this.viewer?.fitWidth();
  }

  toggleView(key) {
    this[key] = !this[key];
    for (const v of this.viewers.values()) v.applyView();
    toast(key === 'showGuides' ? (this.showGuides ? 'Hilfslinien an' : 'Hilfslinien aus') : (this.hideAnnots ? 'Anmerkungen versteckt' : 'Anmerkungen sichtbar'));
  }

  async toggleFullscreen() {
    this.fullscreen = !this.fullscreen;
    document.body.classList.toggle('fullscreen', this.fullscreen);
    await platform.setFullscreen(this.fullscreen);
  }

  /* ================= Favoriten (gespeicherte Werkzeug-Einstellungen) ================= */
  renderFavorites() {
    const g = this.favGroup;
    if (!g) return;
    g.innerHTML = '';
    const favs = this.settings.favorites || [];
    const all = Object.fromEntries([...TOOLS, ...TOOLS2].map(([k, ic, title]) => [k, { ic, title }]));
    favs.forEach((f, i) => {
      const b = iconBtn(all[f.tool]?.ic || 'Star', `Favorit: ${all[f.tool]?.title.split(' (')[0] || f.tool}${f.opts.width ? ' · ' + f.opts.width : ''} – Rechtsklick = entfernen`, () => {
        Object.assign(this.toolOpts[f.tool] ||= {}, structuredClone(f.opts));
        this.saveToolOpts();
        this.setTool(f.tool);
      }, { small: true });
      b.classList.add('fav');
      if (f.opts.color) b.style.color = f.opts.color;
      b.oncontextmenu = (e) => { e.preventDefault(); favs.splice(i, 1); this.saveSettings(); this.renderFavorites(); };
      g.append(b);
    });
    g.append(iconBtn('Star', 'Aktuelles Werkzeug mit Farbe & Breite als Favorit speichern', () => this.addFavorite(), { small: true }));
  }

  addFavorite() {
    const t = this.tool;
    if (!this.toolOpts[t]) return toast('Für dieses Werkzeug gibt es keine Einstellungen zum Speichern.', true);
    (this.settings.favorites ||= []).push({ tool: t, opts: structuredClone(this.toolOpts[t]) });
    if (this.settings.favorites.length > 12) this.settings.favorites.shift();
    this.saveSettings();
    this.renderFavorites();
    toast('Favorit gespeichert ★');
  }

  setTool(t) {
    if (this.viewer?.editing && t !== 'text') this.text.finish();
    if (t !== 'polygon') this.input?.finishPoly();
    this.tool = t;
    for (const [k, b] of Object.entries(this.toolBtns || {})) b.classList.toggle('active', k === t);
    if (t !== 'select') this.viewer?.clearSelection();
    if (t !== 'laser' && !this.presentLaser) this.laser.clear();
    this.renderToolOpts();
    this.text?.syncBar();
    this.updateToolClasses();
  }

  updateToolClasses() {
    for (const v of this.viewers.values()) {
      v.el.classList.toggle('tool-draw', DRAW_TOOLS.has(this.tool));
      v.el.classList.toggle('tool-text', TEXT_TOOLS.has(this.tool));
      v.el.classList.toggle('tool-zoom', this.tool === 'zoom');
      v.el.classList.toggle('tool-laser', this.tool === 'laser');
      v.el.classList.toggle('pan', this.tool === 'hand' || this.input.spaceDown);
      v.el.classList.toggle('pen-only', !!this.settings.penOnly);
    }
  }

  /** Optionen (Farben, Breiten) des aktiven Werkzeugs bzw. der Auswahl */
  renderToolOpts() {
    const g = this.optsGroup;
    if (!g) return;
    g.innerHTML = '';
    const sel = this.viewer?.selectedAnnots() || [];
    const t = this.tool;
    const target = t === 'select' && sel.length ? 'sel' : t;
    const o = this.toolOpts[t] || {};
    const showColors = target === 'sel' ? sel.some((a) => a.color) : ['pen', 'highlighter', 'line', 'arrow', 'rect', 'ellipse', 'stamp', 'textmark', 'polygon', 'measure'].includes(t);
    const hlPal = t === 'highlighter' || (t === 'textmark' && (o.style || 'highlight') === 'highlight');
    if (t === 'note') {
      for (const c of NOTE_COLORS) g.append(h('button.swatch' + (o.color === c ? '.active' : ''), { style: { background: c }, title: c, onclick: () => { o.color = c; this.saveToolOpts(); this.renderToolOpts(); } }));
      return;
    }
    if (showColors) {
      const pal = hlPal ? this.settings.hlPalette : this.settings.palette;
      const cur = target === 'sel' ? sel[0].color : o.color;
      for (const c of pal) {
        g.append(h('button.swatch' + (cur === c ? '.active' : ''), {
          style: { background: c }, title: c,
          onclick: () => this.applyColor(c),
          oncontextmenu: (e) => { e.preventDefault(); this.editPalette(hlPal ? 'hlPalette' : 'palette', pal.indexOf(c)); },
        }));
      }
      const picker = h('input', { type: 'color', value: cur || '#000000', style: { position: 'absolute', opacity: 0, width: 0, height: 0 } });
      picker.onchange = () => {
        const key = hlPal ? 'hlPalette' : 'palette';
        if (!this.settings[key].includes(picker.value)) { this.settings[key].push(picker.value); if (this.settings[key].length > 14) this.settings[key].shift(); this.saveSettings(); }
        this.applyColor(picker.value);
      };
      g.append(h('button.swatch.add', { title: 'Eigene Farbe (Rechtsklick auf Farbe = entfernen)', onclick: () => picker.click() }, '+'), picker);
    }
    const widthsFor = target === 'sel' ? (sel.find((a) => a.width) ? WIDTHS[sel.find((a) => a.width).hl ? 'highlighter' : sel.find((a) => a.width).type === 'ink' ? 'pen' : 'line'] : null) : WIDTHS[t];
    if (widthsFor) {
      const curW = target === 'sel' ? sel.find((a) => a.width)?.width : o.width;
      for (const w of widthsFor) {
        const d = Math.max(3, Math.min(20, t === 'eraser' ? w / 3 : t === 'highlighter' ? w / 2 : w * 2.4));
        g.append(h('div.width-dot' + (Math.abs((curW || 0) - w) < 0.01 ? '.active' : ''), { title: `Breite ${w}`, onclick: () => this.applyWidth(w) },
          h('i', { style: { width: d + 'px', height: d + 'px', background: t === 'eraser' ? 'transparent' : undefined, border: t === 'eraser' ? '1.5px solid currentColor' : undefined } })));
      }
      const num = h('input.mini', { type: 'number', min: 0.2, max: 100, step: 0.2, value: curW ?? '', title: 'Genaue Breite', onchange: (e) => this.applyWidth(+e.target.value), onkeydown: (e) => e.stopPropagation() });
      g.append(num);
    }
    if (t === 'eraser') {
      g.append(h('select.mini', { title: 'Radiermodus', onchange: (e) => { o.mode = e.target.value; this.saveToolOpts(); } },
        h('option', { value: 'stroke', selected: o.mode !== 'point' }, 'Ganze Striche'),
        h('option', { value: 'point', selected: o.mode === 'point' }, 'Punktgenau')));
    }
    if (t === 'textmark') {
      g.append(h('select.mini', { title: 'Art der Markierung', onchange: (e) => {
        o.style = e.target.value;
        o.color = o.style === 'highlight' ? this.settings.hlPalette[0] : '#d32f2f';
        this.saveToolOpts(); this.renderToolOpts();
      } },
      ...[['highlight', 'Hervorheben'], ['underline', 'Unterstreichen'], ['strike', 'Durchstreichen']].map(([v, l]) => h('option', { value: v, selected: (o.style || 'highlight') === v }, l))));
    }
    if (t === 'pen' || t === 'highlighter') {
      g.append(h('select.mini', { title: 'Auto-Snap: gerade Striche rasten an der PDF-Textzeile ein', onchange: (e) => { o.snap = e.target.value; this.saveToolOpts(); } },
        h('option', { value: '', selected: !o.snap }, 'Auto-Snap aus'),
        ...(t === 'pen'
          ? [h('option', { value: 'underline', selected: o.snap === 'underline' }, 'Snap: Unterstreichen'), h('option', { value: 'strike', selected: o.snap === 'strike' }, 'Snap: Durchstreichen')]
          : [h('option', { value: 'highlight', selected: !!o.snap }, 'Snap an Textzeile')])));
    }
    if (t === 'measure') {
      g.append(h('label.mini-label', { title: 'Maßstab der Zeichnung' }, 'Maßstab 1 :', h('input.mini', { type: 'number', min: 0.001, step: 'any', value: o.scale || 1, onchange: (e) => { o.scale = +e.target.value || 1; this.saveToolOpts(); }, onkeydown: (e) => e.stopPropagation() })));
    }
    if (t === 'rect' || t === 'ellipse' || t === 'polygon') {
      g.append(iconBtn('PaintBucket', 'Gefüllt', (e) => { o.fill = !o.fill; e.currentTarget.classList.toggle('active', o.fill); this.saveToolOpts(); }, { small: true }));
      if (o.fill) g.lastChild.classList.add('active');
    }
    if (t === 'text') {
      const to = (this.toolOpts.text ||= {});
      const b = iconBtn('Shrink', 'An Text anpassen: Beim Verlassen passt sich das Textfeld an Länge und Größe des Textes an', () => { to.fit = !to.fit; b.classList.toggle('active', to.fit); this.saveToolOpts(); }, { small: true });
      b.classList.toggle('active', !!to.fit);
      const g2 = iconBtn('MoveHorizontal', 'Automatisch erweitern: Feld wächst beim Schreiben bis zum Seitenrand', () => { this.settings.textAutoGrow = this.settings.textAutoGrow === false; g2.classList.toggle('active', this.settings.textAutoGrow); this.saveSettings(); }, { small: true });
      g2.classList.toggle('active', this.settings.textAutoGrow !== false);
      g.append(g2, b);
    }
    if (t === 'stamp') {
      const preview = h('button.btn', { title: 'Stempel wählen', onclick: (e) => this.stampMenu(e.currentTarget) }, h('span.stamp-preview', { style: { color: o.color, borderColor: o.color } }, o.text), ' ▾');
      g.append(preview);
    }
    if (target === 'sel' && sel.every((a) => a.type === 'stamp')) {
      g.append(h('button.btn', { title: 'Motiv der ausgewählten Stempel ändern', onclick: (e) => this.stampMenu(e.currentTarget, (s) => this.restamp(sel, s)) }, h('span.stamp-preview', { style: { color: sel[0].color, borderColor: sel[0].color } }, sel[0].text), ' ▾'));
    }
    if (target === 'sel') {
      g.append(
        iconBtn('BringToFront', 'In den Vordergrund', () => this.cmd('front'), { small: true }),
        iconBtn('SendToBack', 'In den Hintergrund', () => this.cmd('back'), { small: true }),
        iconBtn('CopyPlus', 'Duplizieren (Strg+D)', () => this.cmd('duplicate'), { small: true }),
        iconBtn('Trash2', 'Löschen (Entf)', () => this.cmd('delete'), { small: true }),
      );
    }
  }

  editPalette(key, i) {
    if (i < 0 || this.settings[key].length <= 1) return;
    this.settings[key].splice(i, 1);
    this.saveSettings();
    this.renderToolOpts();
  }

  applyColor(c) {
    const v = this.viewer;
    const sel = v?.selectedAnnots() || [];
    if (this.tool === 'select' && sel.length) {
      v.doc.checkpoint();
      for (const a of sel) if ('color' in a && a.type !== 'note') a.color = c;
      v.redrawPage(v.selection.pageId);
    } else if (this.toolOpts[this.tool]) {
      this.toolOpts[this.tool].color = c;
      this.saveToolOpts();
    }
    this.renderToolOpts();
  }

  applyWidth(w) {
    if (!(w > 0)) return;
    const v = this.viewer;
    const sel = v?.selectedAnnots() || [];
    if (this.tool === 'select' && sel.length) {
      v.doc.checkpoint();
      for (const a of sel) if ('width' in a) a.width = w;
      v.redrawPage(v.selection.pageId);
    } else if (this.toolOpts[this.tool]) {
      this.toolOpts[this.tool].width = w;
      this.saveToolOpts();
    }
    this.renderToolOpts();
  }

  /** Stempel-Auswahl. apply(s) – ohne: Motiv für neue Stempel */
  stampMenu(anchor, apply) {
    const r = anchor.getBoundingClientRect();
    const o = this.toolOpts.stamp;
    apply ||= (s) => { Object.assign(o, s); this.saveToolOpts(); this.renderToolOpts(); };
    const tile = (s) => h('button.stamp-tile', { title: stampText(s.text), onclick: () => { m.close(); apply(s); } }, h('span.stamp-preview', { style: { color: s.color, borderColor: s.color } }, stampText(s.text)));
    const m = menu(r.left, r.bottom + 4, [
      h('div.stamp-grid', {}, [...this.settings.stamps, ...STAMP_MOTIFS].map(tile)),
      '-',
      { label: 'Eigenen Stempel anlegen…', icon: 'Plus', onclick: () => this.newStamp() },
      { label: 'Größe: klein / mittel / groß', icon: 'Scaling', onclick: () => { o.size = o.size >= 40 ? 20 : o.size >= 28 ? 44 : 28; this.saveToolOpts(); toast('Stempelgröße: ' + o.size); } },
    ]);
  }

  async newStamp() {
    const txt = h('input.mini', { value: '', placeholder: 'z. B. Genehmigt', style: { width: '220px' } });
    const col = h('input', { type: 'color', value: '#d32f2f' });
    setTimeout(() => txt.focus(), 50);
    const ok = await modal('Neuer Stempel', h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' } }, txt, col), [{ label: 'Abbrechen', value: false }, { label: 'Anlegen', value: true, primary: true }], { enterValue: true });
    if (!ok || !txt.value.trim()) return;
    const s = { text: txt.value.trim(), color: col.value };
    this.settings.stamps.push(s);
    this.saveSettings();
    Object.assign(this.toolOpts.stamp, s);
    this.saveToolOpts();
    this.setTool('stamp');
  }

  /** Motiv (Text + Farbe) bereits gesetzter Stempel ändern */
  restamp(list, s) {
    const v = this.viewer;
    v.doc.checkpoint();
    for (const a of list) {
      const cx = a.x + a.w / 2;
      a.text = stampText(s.text);
      a.color = s.color;
      a.w = measureStamp(a.text, a.h);
      a.x = cx - a.w / 2; // Mitte bleibt, wo sie war
    }
    v.redrawPage(v.selection.pageId || v.doc.pages[v.current].id);
    v.renderSelection();
    this.renderToolOpts();
  }

  async editStampText(viewer, pageId, id) {
    const a = viewer.doc.pageById(pageId).annots.find((q) => q.id === id);
    const txt = h('input.mini', { value: a.text, style: { width: '240px' } });
    const col = h('input', { type: 'color', value: a.color });
    const grid = h('div.stamp-grid', {}, [...this.settings.stamps, ...STAMP_MOTIFS].map((s) => h('button.stamp-tile', {
      type: 'button', onclick: () => { txt.value = stampText(s.text); col.value = s.color; },
    }, h('span.stamp-preview', { style: { color: s.color, borderColor: s.color } }, stampText(s.text)))));
    setTimeout(() => txt.select(), 50);
    const body = h('div', {}, h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', marginBottom: '10px' } }, txt, col), h('div.mini-label', {}, 'Motiv wählen (Platzhalter: {datum}, {zeit}):'), grid);
    const ok = await modal('Stempel ändern', body, [{ label: 'Abbrechen', value: false }, { label: 'OK', value: true, primary: true }], { enterValue: true });
    if (!ok || !txt.value.trim()) return;
    viewer.setSelection(pageId, [id]);
    this.restamp([a], { text: txt.value.trim(), color: col.value });
  }

  editLabel(viewer, pageId, id) { return F.editLabel(this, viewer, pageId, id); }

  zoomBy(f) { this.viewer && this.viewer.setZoom(this.viewer.zoom * f); }
  zoomMenu(anchor) {
    const r = anchor.getBoundingClientRect();
    menu(r.left, r.bottom + 4, [
      ...[0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4].map((z) => ({ label: Math.round(z * 100) + ' %', onclick: () => this.viewer?.setZoom(z) })),
      '-',
      { label: 'Seitenbreite', icon: 'MoveHorizontal', onclick: () => this.viewer?.fitWidth() },
      { label: 'Ganze Seite', icon: 'Maximize', onclick: () => this.viewer?.fitPage() },
    ]);
  }

  loadToolOpts() {
    try {
      const saved = JSON.parse(localStorage.getItem('inkora.tools') || '{}');
      const o = structuredClone(DEFAULT_TOOL_OPTS);
      for (const k of Object.keys(o)) Object.assign(o[k], saved[k] || {});
      return o;
    } catch { return structuredClone(DEFAULT_TOOL_OPTS); }
  }
  saveToolOpts() { localStorage.setItem('inkora.tools', JSON.stringify(this.toolOpts)); }
  saveSettings() { storeSettings(this.settings); }
  onSettingsChanged() {
    const rk = JSON.stringify([this.settings.hiddenTools, this.settings.tooltips]);
    if (rk !== this.ribbonKey) { this.ribbonKey = rk; this.buildRibbon(); this.updateUndo(); }
    this.updateToolClasses();
    this.renderToolOpts();
    for (const v of this.viewers.values()) v.renderSelection();
  }

  /* ================= Callbacks vom Viewer ================= */
  onSelectionChanged() { this.renderToolOpts(); }
  onEditingChanged() {}
  onZoomChanged(v) { if (v === this.viewer) this.updateStatus(); }
  onCurrentPageChanged(v) {
    if (v !== this.viewer) return;
    this.updateStatus();
    this.sidebar.markCurrent();
  }
  onPageChanged(doc, pageId) {
    if (doc === this.doc) this.sidebar.invalidateThumb(pageId);
  }
  setActivePage(viewer, pageId) {
    const i = viewer.doc.pageIndex(pageId);
    if (i >= 0 && i !== viewer.current) {
      viewer.current = i;
      this.onCurrentPageChanged(viewer);
    }
  }
  afterPagesChanged() {
    const v = this.viewer;
    v.sync();
    this.sidebar.thumbCache.clear();
    this.sidebar.refresh();
    this.updateStatus();
    this.updateUndo();
  }

  updateStatus() {
    const v = this.viewer;
    document.getElementById('st-page').textContent = v ? `Seite ${v.current + 1} von ${v.doc.pages.length}` : '';
    const z = v ? Math.round(v.zoom * 100) + ' %' : '';
    document.getElementById('st-zoom').textContent = z;
    if (this.zoomLabel) this.zoomLabel.textContent = z || '—';
  }
  updateUndo() {
    if (!this.undoBtn) return;
    this.undoBtn.disabled = !this.doc?.undoStack.length;
    this.redoBtn.disabled = !this.doc?.redoStack.length;
  }

  undo() {
    const v = this.viewer;
    if (!v) return;
    if (v.editing) return document.execCommand('undo');
    v.clearSelection();
    if (v.doc.undo()) { v.sync(); this.sidebar.thumbCache.clear(); this.sidebar.refresh(); this.updateStatus(); }
    this.updateUndo();
  }
  redo() {
    const v = this.viewer;
    if (!v) return;
    if (v.editing) return document.execCommand('redo');
    v.clearSelection();
    if (v.doc.redo()) { v.sync(); this.sidebar.thumbCache.clear(); this.sidebar.refresh(); this.updateStatus(); }
    this.updateUndo();
  }

  /* ================= Auswahl-Befehle ================= */
  cmd(name) {
    const v = this.viewer;
    if (!v) return;
    const page = v.selection.pageId && v.doc.pageById(v.selection.pageId);
    const sel = v.selectedAnnots();
    switch (name) {
      case 'copy':
      case 'cut':
        if (!sel.length) return;
        this.clipboard = JSON.stringify(sel);
        if (name === 'cut') this.cmd('delete');
        break;
      case 'paste': {
        if (!this.clipboard) return;
        const items = JSON.parse(this.clipboard).map((a) => ({ ...a, id: uid() }));
        const pg = v.doc.pages[v.current];
        const u = unionBox(items.map(bbox));
        const lc = this.lastClick?.viewer === v && this.lastClick.pageId === pg.id ? this.lastClick : null;
        const to = lc ? { ...u, x: lc.x, y: lc.y } : { ...u, x: u.x + 12, y: u.y + 12 };
        items.forEach((a) => transformAnnot(a, u, to));
        v.doc.checkpoint();
        pg.annots.push(...items);
        this.clipboard = JSON.stringify(items);
        v.redrawPage(pg.id);
        this.setTool('select');
        v.setSelection(pg.id, items.map((a) => a.id));
        break;
      }
      case 'duplicate': {
        if (!sel.length) return;
        const items = sel.map((a) => ({ ...structuredClone(a), id: uid() }));
        const u = unionBox(items.map(bbox));
        items.forEach((a) => transformAnnot(a, u, { ...u, x: u.x + 12, y: u.y + 12 }));
        v.doc.checkpoint();
        page.annots.push(...items);
        v.redrawPage(page.id);
        v.setSelection(page.id, items.map((a) => a.id));
        break;
      }
      case 'delete':
        if (!sel.length) return;
        v.doc.checkpoint();
        page.annots = page.annots.filter((a) => !v.selection.ids.has(a.id));
        v.clearSelection();
        v.redrawPage(page.id);
        break;
      case 'front':
      case 'back': {
        if (!sel.length) return;
        v.doc.checkpoint();
        const rest = page.annots.filter((a) => !v.selection.ids.has(a.id));
        page.annots = name === 'front' ? [...rest, ...sel] : [...sel, ...rest];
        v.redrawPage(page.id);
        break;
      }
      case 'selectAll': {
        const pg = v.doc.pages[v.current];
        this.setTool('select');
        v.setSelection(pg.id, pg.annots.map((a) => a.id));
        break;
      }
    }
  }

  nudge(dx, dy) {
    const v = this.viewer;
    const sel = v.selectedAnnots();
    if (!sel.length) return false;
    const page = v.doc.pageById(v.selection.pageId);
    if (!this.nudging) { v.doc.checkpoint(); this.nudging = true; }
    clearTimeout(this.nudgeT);
    this.nudgeT = setTimeout(() => { this.nudging = false; }, 800);
    for (const a of sel) {
      const b = bbox(a);
      transformAnnot(a, b, { ...b, x: b.x + dx, y: b.y + dy });
    }
    v.redrawPage(page.id);
    return true;
  }

  /* ================= Bilder, Notizen, Zwischenablage ================= */
  async insertImage(dataUrl) {
    const v = this.viewer;
    if (!v) return toast('Bitte zuerst ein Dokument öffnen.', true);
    dataUrl ??= await platform.pickImageDataUrl();
    if (!dataUrl) return;
    const img = new Image();
    img.src = dataUrl;
    await img.decode().catch(() => {});
    const asset = uid();
    v.doc.assets[asset] = dataUrl;
    const pg = v.doc.pages[v.current];
    const size = v.doc.pageSize(pg);
    let w = img.naturalWidth * 0.75, hh = img.naturalHeight * 0.75;
    const f = Math.min(1, (size.w * 0.6) / w, (size.h * 0.6) / hh);
    w *= f; hh *= f;
    const lc = this.lastClick?.pageId === pg.id ? this.lastClick : null;
    const a = { id: uid(), type: 'image', asset, x: lc ? lc.x : (size.w - w) / 2, y: lc ? lc.y : (size.h - hh) / 3, w, h: hh };
    v.doc.checkpoint();
    pg.annots.push(a);
    v.redrawPage(pg.id);
    this.setTool('select');
    v.setSelection(pg.id, [a.id]);
  }

  pasteImageFile(file) {
    const r = new FileReader();
    r.onload = () => this.insertImage(r.result);
    r.readAsDataURL(file);
  }

  onPaste(e) {
    const v = this.viewer;
    if (!v || v.editing || e.target.closest?.('input,textarea,[contenteditable="true"]')) return;
    const item = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith('image/'));
    if (item) { e.preventDefault(); this.pasteImageFile(item.getAsFile()); return; }
    if (this.clipboard) { e.preventDefault(); this.cmd('paste'); return; }
    const text = e.clipboardData?.getData('text/plain');
    if (text) {
      e.preventDefault();
      const pg = v.doc.pages[v.current];
      const lc = this.lastClick?.pageId === pg.id ? this.lastClick : { x: 60, y: 60 };
      this.text.create(v, pg.id, lc.x, lc.y);
      document.execCommand('insertText', false, text);
    }
  }

  openNote(viewer, pageId, id, isNew = false) {
    document.querySelector('.note-pop')?.remove();
    const page = viewer.doc.pageById(pageId);
    const a = page.annots.find((q) => q.id === id);
    const el = viewer.objElement(pageId, id);
    const r = el.getBoundingClientRect();
    const snap = viewer.doc.snapshot();
    const ta = h('textarea', { value: a.text || '', placeholder: 'Notiz schreiben…', spellcheck: this.settings.spellcheck, lang: this.settings.spellLang });
    ta.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Tab') { e.preventDefault(); document.execCommand('insertText', false, '\t'); }
      if (e.key === 'Escape') close();
    });
    const colors = h('div', { style: { display: 'flex', gap: '4px' } }, NOTE_COLORS.map((c) => h('button.swatch', {
      style: { background: c, width: '16px', height: '16px' },
      onclick: () => { a.color = c; pop.style.background = shade(c); viewer.renderObjects(viewer.views.get(pageId)); },
    })));
    const pop = h('div.note-pop', { style: { left: Math.min(innerWidth - 280, r.right + 8) + 'px', top: Math.min(innerHeight - 240, r.top) + 'px', background: shade(a.color) } },
      ta,
      h('div.row', {}, colors, h('div.spacer'), h('span', {}, a.created ? new Date(a.created).toLocaleString('de-DE') : ''),
        iconBtn('Trash2', 'Notiz löschen', () => { page.annots = page.annots.filter((q) => q.id !== id); viewer.doc.pushUndo(snap); close(true); }, { small: true }),
        iconBtn('Check', 'Schließen', () => close(), { small: true })));
    const close = (deleted = false) => {
      document.removeEventListener('pointerdown', away, true);
      pop.remove();
      if (!deleted) {
        const changed = ta.value !== (a.text || '') || isNew;
        a.text = ta.value;
        if (changed) viewer.doc.pushUndo(snap);
      }
      viewer.redrawPage(pageId);
    };
    const away = (e) => { if (!pop.contains(e.target)) close(); };
    document.body.append(pop);
    setTimeout(() => { document.addEventListener('pointerdown', away, true); ta.focus(); }, 0);
  }

  /* ================= Präsentation ================= */
  async present(on) {
    if (!this.viewer && on) return;
    this.presenting = on;
    document.body.classList.toggle('presenting', on);
    document.getElementById('present-bar')?.remove();
    await platform.setFullscreen(on);
    if (on) {
      this.prePresentTool = this.tool;
      this.setTool('laser');
      const bar = h('div#present-bar', {},
        iconBtn('ChevronLeft', 'Vorherige Seite', () => this.go(-1)),
        iconBtn('ChevronRight', 'Nächste Seite', () => this.go(1)),
        iconBtn('Crosshair', 'Laser', () => this.setTool('laser')),
        iconBtn('PenLine', 'Stift', () => this.setTool('pen')),
        iconBtn('Highlighter', 'Marker', () => this.setTool('highlighter')),
        iconBtn('Eraser', 'Radierer', () => this.setTool('eraser')),
        iconBtn('X', 'Beenden (Esc)', () => this.present(false)));
      document.body.append(bar);
      setTimeout(() => this.viewer.fitPage(), 250);
    } else {
      this.setTool(this.prePresentTool || 'pen');
      setTimeout(() => this.viewer?.fitWidth(), 250);
    }
  }
  go(d) {
    const v = this.viewer;
    if (!v) return;
    v.scrollToPage(clamp(v.current + d, 0, v.doc.pages.length - 1), this.presenting ? 'center' : 'start');
  }

  /* ================= Tastatur ================= */
  bindKeys() {
    document.addEventListener('keydown', (e) => this.handleKey(e));
    document.addEventListener('keyup', (e) => {
      if (e.code === 'Space' && this.input.spaceDown) { this.input.spaceDown = false; this.updateToolClasses(); }
    });
  }

  handleKey(e) {
    const tgt = e.target;
    const inField = tgt.closest?.('input,textarea,select,[contenteditable="true"]');
    if (document.querySelector('.modal-back')) return;
    const k = e.key;
    const ctrl = e.ctrlKey || e.metaKey;
    const v = this.viewer;

    if (ctrl) {
      const lk = k.toLowerCase();
      const map = {
        o: () => this.openDialog(),
        n: () => F.newNotebookDialog(this),
        t: () => this.newNotebook(),
        s: () => this.save(this.doc, e.shiftKey),
        p: () => this.print(),
        w: () => this.doc && this.closeDoc(this.doc),
        f: () => this.sidebar.focusSearch(),
        b: () => (e.shiftKey ? this.sidebar.addBookmark() : this.sidebar.toggle()),
        '0': () => v?.fitPage(),
        '1': () => v?.fitWidth(),
        '2': () => this.setLayout('single'), '3': () => this.setLayout('two'), '4': () => this.setLayout('cover'),
        h: () => (e.shiftKey ? this.toggleView('hideAnnots') : this.toggleView('showGuides')),
        '+': () => this.zoomBy(1.2), '=': () => this.zoomBy(1.2), '-': () => this.zoomBy(1 / 1.2),
      };
      if (inField && !'osp'.includes(lk)) return;
      if (map[lk]) { e.preventDefault(); map[lk](); return; }
      if (k === 'Tab' && this.docs.length > 1) {
        e.preventDefault();
        const i = this.docs.indexOf(this.doc);
        this.activate(this.docs[(i + (e.shiftKey ? -1 : 1) + this.docs.length) % this.docs.length]);
        return;
      }
      if (!v) return;
      if (lk === 'z' && !e.shiftKey) { e.preventDefault(); this.undo(); return; }
      if (lk === 'y' || (lk === 'z' && e.shiftKey)) { e.preventDefault(); this.redo(); return; }
      if (lk === 'c') { if (v.selection.ids.size) { e.preventDefault(); this.cmd('copy'); } return; }
      if (lk === 'x') { if (v.selection.ids.size) { e.preventDefault(); this.cmd('cut'); } return; }
      if (lk === 'd') { e.preventDefault(); this.cmd('duplicate'); return; }
      if (lk === 'a') { e.preventDefault(); this.cmd('selectAll'); return; }
      return; // Strg+V läuft über das paste-Event
    }
    if (inField) return;

    if (k === 'F5') { e.preventDefault(); this.present(!this.presenting); return; }
    if (k === 'F11') { e.preventDefault(); this.toggleFullscreen(); return; }
    if (k === 'Enter' && this.input.poly) { e.preventDefault(); this.input.finishPoly(); return; }
    if (k === 'Escape') {
      if (this.input.cancelPoly()) return;
      if (this.fullscreen && !this.presenting) return this.toggleFullscreen();
      if (this.presenting) return this.present(false);
      if (v?.selection.ids.size) return v.clearSelection();
      return this.setTool('select');
    }
    if (!v) return;
    if (k === 'Delete' || k === 'Backspace') { if (v.selection.ids.size) { e.preventDefault(); this.cmd('delete'); } return; }
    if (k.startsWith('Arrow') && v.selection.ids.size) {
      e.preventDefault();
      const s = e.shiftKey ? 10 : 1;
      this.nudge(k === 'ArrowLeft' ? -s : k === 'ArrowRight' ? s : 0, k === 'ArrowUp' ? -s : k === 'ArrowDown' ? s : 0);
      return;
    }
    if (k === 'PageDown' || (this.presenting && (k === 'ArrowRight' || k === 'ArrowDown' || k === ' '))) { e.preventDefault(); this.go(1); return; }
    if (k === 'PageUp' || (this.presenting && (k === 'ArrowLeft' || k === 'ArrowUp'))) { e.preventDefault(); this.go(-1); return; }
    if (k === 'Home' && !e.repeat) { v.scrollToPage(0); return; }
    if (k === 'End' && !e.repeat) { v.scrollToPage(v.doc.pages.length - 1); return; }
    if (e.code === 'Space') {
      e.preventDefault();
      if (!this.input.spaceDown) { this.input.spaceDown = true; this.updateToolClasses(); }
      return;
    }
    // „Einfach lostippen“ nach Klick auf leere Stelle (wie OneNote)
    if (this.tool === 'select' && this.lastClick?.viewer === v && k.length === 1 && !e.altKey) {
      e.preventDefault();
      const lc = this.lastClick;
      this.lastClick = null;
      this.text.create(v, lc.pageId, lc.x, lc.y);
      document.execCommand('insertText', false, k);
      return;
    }
    const tool = TOOL_KEYS[k.toLowerCase()];
    if (tool && !e.altKey) { this.setTool(tool); return; }
  }

  bindDrop() {
    let hint = null;
    const ws = this.workspace;
    const isFiles = (e) => e.dataTransfer?.types.includes('Files');
    document.addEventListener('dragover', (e) => {
      if (!isFiles(e)) return;
      e.preventDefault();
      if (!hint) { hint = h('div.drop-hint', {}, 'PDF oder Bild hier ablegen'); ws.append(hint); }
    });
    document.addEventListener('dragleave', (e) => { if (!e.relatedTarget && hint) { hint.remove(); hint = null; } });
    document.addEventListener('drop', async (e) => {
      hint?.remove();
      hint = null;
      if (!isFiles(e)) return;
      e.preventDefault();
      for (const f of e.dataTransfer.files) {
        if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) await this.openFile({ name: f.name, path: null, bytes: new Uint8Array(await f.arrayBuffer()) });
        else if (f.type.startsWith('image/')) {
          const v = this.viewer;
          const pv = v?.viewAt(e.clientX, e.clientY);
          if (pv) { const [x, y] = v.toPage(pv, e.clientX, e.clientY); this.lastClick = { viewer: v, pageId: pv.id, x, y }; v.current = v.doc.pageIndex(pv.id); }
          this.pasteImageFile(f);
        }
      }
    });
  }
}

/* ================= Laserpointer ================= */
class Laser {
  constructor(canvas, host) {
    this.c = canvas;
    this.host = host;
    this.pts = [];
    this.raf = 0;
    new ResizeObserver(() => this.resize()).observe(host);
  }
  resize() {
    const d = devicePixelRatio || 1;
    this.c.width = this.host.clientWidth * d;
    this.c.height = this.host.clientHeight * d;
  }
  point(x, y) {
    const r = this.host.getBoundingClientRect();
    this.pts.push({ x: x - r.left, y: y - r.top, t: performance.now() });
    if (!this.raf) this.raf = requestAnimationFrame(() => this.draw());
  }
  clear() { this.pts = []; const ctx = this.c.getContext('2d'); ctx.clearRect(0, 0, this.c.width, this.c.height); }
  draw() {
    this.raf = 0;
    const ctx = this.c.getContext('2d');
    const d = devicePixelRatio || 1;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.clearRect(0, 0, this.c.width, this.c.height);
    const now = performance.now();
    this.pts = this.pts.filter((p) => now - p.t < 450);
    const n = this.pts.length;
    if (!n) return;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 1; i < n; i++) {
      const a = 1 - (now - this.pts[i].t) / 450;
      ctx.strokeStyle = `rgba(255, 40, 60, ${a * 0.7})`;
      ctx.lineWidth = 2 + a * 5;
      ctx.beginPath();
      ctx.moveTo(this.pts[i - 1].x, this.pts[i - 1].y);
      ctx.lineTo(this.pts[i].x, this.pts[i].y);
      ctx.stroke();
    }
    const p = this.pts[n - 1];
    ctx.shadowColor = 'rgba(255,0,40,.9)';
    ctx.shadowBlur = 16;
    ctx.fillStyle = '#ff2a3d';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    this.raf = requestAnimationFrame(() => this.draw());
  }
}

function shade(c) {
  // helle Variante der Notizfarbe für das Popup
  const n = parseInt((c || '#ffd43b').slice(1), 16);
  const mix = (v) => Math.round(v + (255 - v) * 0.6);
  return `rgb(${mix((n >> 16) & 255)}, ${mix((n >> 8) & 255)}, ${mix(n & 255)})`;
}

const app = new App();
window.inkora = app;
app.init();
