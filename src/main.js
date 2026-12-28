// Inkora – Hauptmodul
import { isMac, h, icon, iconBtn, menu, modal, toast, uid, clamp, numCombo, keyCombo, colorPicker, isWebKitGTK } from './util.js';
import * as platform from './platform.js';
import { Doc, PROTECTED } from './doc.js';
import { Viewer } from './viewer.js';
import { Input, DRAW_TOOLS, TEXT_TOOLS, stampText } from './input.js';
import * as F from './features.js';
import * as T from './telemetry.js';
import { initLinuxPen } from './linuxpen.js';
import { TextEditor } from './textedit.js';
import { Sidebar } from './sidebar.js';
import { Pages } from './pages.js';
import { buildPdf, printDoc } from './export.js';
import { loadSettings, storeSettings, applySettings, openSettings, autosaveMode } from './settings.js';
import { initI18n, resolveLang, fileWord, t as tr } from './i18n.js';
import { bbox, unionBox, restack, putOnTop, transformAnnot, measureStamp, patternList, patternLabel, patternKey } from './draw.js';
import { checkOpts, checkToolOpts } from './sicher.js';
import { Ruler } from './ruler.js';
import { cursorFor } from './cursor.js';
import { BLOCK_CSS } from './rasterize.js';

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
  ['fill', 'PaintBucket', 'Füllen (F) – in eine geschlossene Form klicken; gleiche Farbe nochmal = leeren', 'Füllen'],
  ['lasso', 'Lasso', 'Lasso-Auswahl (Q)', 'Lasso'],
  ['snapshot', 'Camera', 'Schnappschuss (C) – Bereich als Bild kopieren', 'Foto'],
  ['zoom', 'ZoomIn', 'Lupe (Z) – Klick vergrößert, Alt+Klick verkleinert, Rahmen ziehen', 'Lupe'],
];
// Reiter der Werkzeugleiste (wie ein Menüband): [id, Name]
const RIBBON_TABS = [['file', 'Datei'], ['start', 'Start'], ['draw', 'Zeichnen'], ['insert', 'Einfügen'], ['pages', 'Seiten'], ['view', 'Ansicht']];
const BARS = { 'rt-left': 'headL', 'rt-right': 'head', ribbon: null, subbar: 'sub', 'st-tools-l': 'bottomL', 'st-tools': 'bottom' }; // Leiste → Liste (ribbon: Liste des aktiven Reiters; rt-left/rt-right: links/rechts neben den Reitern; st-tools-l/st-tools: Statusleiste links/rechts)
// Ein-/ausblendbare Gruppen der Werkzeugleiste (Einstellungen → Werkzeugleiste)
const RIBBON_GROUPS = [
  ['g:file', 'Datei (Öffnen, Speichern, Export, Drucken)'], ['g:undo', 'Rückgängig / Wiederholen'], ['image', 'Bild einfügen'], ['math', 'Formeln, Tabellen, KV-Diagramme, Graphen'], ['ruler', 'Lineal'], ['guides', 'Hilfslinien'],
  ['g:fav', 'Favoriten'], ['g:opts', 'Werkzeug-Optionen (Farben, Breiten)'], ['g:pages', 'Seiten (einfügen, drehen, löschen, Dokument)'],
  ['g:zoom', 'Zoom'], ['g:view', 'Ansicht (Seitenleiste, Ansicht, Präsentation)'],
];
const MAX_COLORS = 24;
const TOOL_KEYS = { v: 'select', p: 'pen', h: 'highlighter', e: 'eraser', t: 'text', l: 'line', a: 'arrow', r: 'rect', o: 'ellipse', n: 'note', s: 'stamp', k: 'laser', m: 'textmark', x: 'textselect', g: 'polygon', d: 'measure', q: 'lasso', c: 'snapshot', z: 'zoom', f: 'fill' };
const STAMP_SIZES = [12, 16, 20, 24, 28, 36, 44, 56, 72, 96];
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
  fill: { color: '#1971c2', opacity: 0.5 },
};

class App {
  constructor() {
    this.settings = loadSettings();
    initI18n(resolveLang(this.settings));
    if (isMac) platform.setMacMenu();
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
    document.body.classList.toggle('webkitgtk', isWebKitGTK);
    initLinuxPen();
    await applySettings(this.settings);
    this.workspace = document.getElementById('workspace');
    document.head.append(h('style', {}, BLOCK_CSS));
    this.input = new Input(this);
    this.text = new TextEditor(this);
    this.pages = new Pages(this);
    this.sidebar = new Sidebar(this);
    this.ruler = new Ruler(this);
    this.laser = new Laser(document.getElementById('laser-canvas'), this.workspace);
    document.getElementById('tab-new').append(icon('Plus'));
    document.getElementById('tab-new').onclick = (e) => this.newMenu(e.currentTarget);
    document.getElementById('btn-settings').append(icon('Palette'));
    document.getElementById('btn-settings').onclick = () => openSettings(this);
    document.getElementById('btn-prefs').append(icon('Settings'));
    document.getElementById('btn-prefs').onclick = () => openSettings(this, 'Allgemein');
    this.showGuides = !!this.settings.guidesOnStart;
    this.bindRibbonDrag();
    // Stiftvibration: kurzer Klick beim Antippen von Knöpfen und Menüeinträgen mit dem Stift
    document.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'pen' && this.settings.penHaptics && e.target.closest?.('button, .swatch, .mi, .ribbon-tab')) platform.penHaptic(e.pointerId, 'click').catch(() => {});
    }, true);
    // Glas-Effekt: Höhe der Leisten über/unter der Ansicht messen, die Ansicht läuft dahinter weiter
    const glassRO = new ResizeObserver(() => {
      const app = document.getElementById('app'), body = document.getElementById('body');
      let top = 0;
      for (const el of app.children) { if (el === body) break; top += el.offsetHeight; }
      const st = document.documentElement.style;
      st.setProperty('--glass-top', top + 'px');
      st.setProperty('--glass-bottom', document.getElementById('statusbar').offsetHeight + 'px');
    });
    for (const id of ['tabbar', 'ribbon-tabs', 'ribbon', 'subbar', 'statusbar']) glassRO.observe(document.getElementById(id));
    this.buildRibbon();
    this.renderTabs();
    this.renderStart();
    this.bindKeys();
    this.bindDrop();
    document.addEventListener('paste', (e) => this.onPaste(e));
    // Nach dem Ruhezustand (macOS) sind Zeichenflächen oft leer: alles neu zeichnen
    let beat = Date.now();
    const wake = () => { for (const v of this.allViewers()) v.rerenderAll(true); };
    setInterval(() => { const late = Date.now() - beat; beat = Date.now(); if (late > 20000) setTimeout(wake, 300); }, 5000);
    let hidAt = 0;
    document.addEventListener('visibilitychange', () => { if (document.hidden) hidAt = Date.now(); else if (hidAt && Date.now() - hidAt > 20000) setTimeout(wake, 300); });
    window.__inkoraHasDirty = () => this.docs.some((d) => d.dirty);
    platform.onCloseRequested(() => this.confirmQuit());
    await platform.importRecent(this.getRecent().map((r) => r.path));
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
    await T.applyTelemetry(this.settings, true);
    T.askConsent(this);
    this.syncNewTemplate();
  }

  /* ================= Dokumente & Tabs ================= */
  /** f: {name, path, bytes}; ohne bytes wird path gelesen. false = fehlgeschlagen */
  async openFile(f) {
    const existing = f.path && this.docs.find((d) => d.path === f.path);
    if (existing) return this.activate(existing);
    const wait = this.showLoading(f.name);
    try {
      await new Promise((r) => setTimeout(r, 30)); // Ladekreis erst anzeigen lassen
      const stop = new AbortController();
      const loading = (async () => Doc.open({ ...f, bytes: f.bytes ?? await platform.readFile(f.path) }, { signal: stop.signal }))();
      const doc = await Promise.race([loading, wait.cancelled]);
      if (!doc) { stop.abort(); loading.then((d) => d.destroy(), () => {}); return; } // abgebrochen
      this.addDoc(doc);
      if (doc.locked) toast(PROTECTED, true, 8000); // gleich sagen, nicht erst nach einer Stunde Arbeit beim Speichern
      if (doc.lost) toast('In dieser PDF sind Anhänge beschädigt. Beim Speichern gehen sie verloren.', true, 8000);
      if (f.path) this.addRecent(f.path, f.name);
      this.resumePage(doc);
      T.track('document_opened');
    } catch (e) {
      console.error(e);
      toast(e?.name === 'PasswordException' ? 'Passwortgeschützte PDFs werden noch nicht unterstützt.' : e === platform.NOT_ALLOWED ? 'Inkora darf nur Dateien öffnen, die du selbst ausgewählt hast. Wähle diese bitte über „Öffnen“.' : 'Datei konnte nicht geöffnet werden: ' + (e.message || e), true, 5000);
      return false;
    } finally { wait.close(); }
  }

  /** Ladekreis über der Arbeitsfläche; nach 10 s Hinweis, dass etwas nicht stimmt */
  showLoading(name) {
    let cancel;
    const cancelled = new Promise((r) => { cancel = () => r(null); });
    const hint = h('small', {}, '');
    const el = h('div.loading-box', {}, h('div.spinner'), h('b', {}, 'Öffne „' + name + '“ …'), hint, h('button.btn', { onclick: cancel }, 'Abbrechen'));
    this.workspace.append(el);
    const t = setTimeout(() => { el.classList.add('late'); hint.textContent = 'Das dauert ungewöhnlich lange. Die Datei ist sehr groß oder beschädigt. Du kannst weiter warten oder abbrechen.'; }, 10000);
    return { cancelled, close: () => { clearTimeout(t); el.remove(); } };
  }

  /** Startordner der Datei-Dialoge (Einstellungen → Speichern): Ordner der offenen Datei, fester Ordner oder der des Systems (undefined) */
  startDir(kind) {
    const s = this.settings, mode = s[kind + 'Dir'] || 'doc';
    if (mode === 'fixed') return s[kind + 'DirPath'] || undefined;
    const p = mode === 'doc' && this.doc?.path;
    return p && !p.startsWith('download:') ? p.replace(/[\\/][^\\/]*$/, '') : undefined;
  }

  async openDialog() {
    for (const f of await platform.pickPdfs(true, this.startDir('open'))) await this.openFile(f);
  }

  newNotebook(pattern = this.settings.defaultPattern) {
    const n = this.docs.filter((d) => !d.path && d.name.startsWith(tr('Neues Notizbuch'))).length;
    const doc = Doc.blank(pattern === 'same' ? 'lined' : pattern, 'A4', 1);
    if (n) doc.name += ' ' + (n + 1);
    this.addDoc(doc);
    T.track('notebook_created');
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
      const top = v.el.scrollTop < 1;
      v.fitWidth(true);
      if (v.zoom > 1.6) v.setZoom(1.6);
      if (top) v.el.scrollTop = 0; // der Zoom hält die Fenstermitte fest, ein frisch geöffnetes Dokument beginnt aber oben
    });
  }

  activate(doc) {
    if (this.viewer?.editing) this.text.finish();
    if (this.split && this.split.doc !== doc) this.closeSplit();
    this.doc = doc;
    this.viewer = doc ? this.viewers.get(doc.id) : null;
    for (const v of this.viewers.values()) v.el.classList.toggle('active', v === this.viewer);
    this.focusViewer(this.viewer);
    this.renderTabs();
    this.renderStart();
    this.sidebar.refresh();
    this.updateStatus();
    this.updateToolClasses();
    this.text?.syncBar();
    this.updateUndo();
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
    this.rememberPage(doc);
    if (this.viewer?.editing && this.doc === doc) this.text.finish();
    if (this.split?.doc === doc) this.closeSplit();
    const i = this.docs.indexOf(doc);
    this.docs.splice(i, 1);
    this.viewers.get(doc.id)?.destroy();
    this.viewers.delete(doc.id);
    try { doc.destroy(); } catch (e) { console.error(e); } // darf das Aufräumen der Tabs nie verhindern
    if (this.doc === doc) this.activate(this.docs[Math.min(i, this.docs.length - 1)] || null);
    else this.renderTabs();
    return true;
  }

  async confirmQuit() {
    for (const d of this.docs) this.rememberPage(d);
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

  /* ================= Geteilte Ansicht ================= */
  allViewers() { return [...this.viewers.values(), ...(this.split ? [this.split] : [])]; }

  /** Angetippte Hälfte wird aktiv (Seitenzahl, Zoom, Einfügen … beziehen sich auf sie) */
  focusViewer(v) {
    if (v && v !== this.viewer) {
      if (this.viewer?.editing) this.text.finish();
      this.viewer?.clearSelection();
      this.viewer = v;
      this.updateStatus();
      this.sidebar.markCurrent();
    }
    for (const w of this.allViewers()) w.el.classList.toggle('focus-side', !!this.split && w === this.viewer);
  }

  toggleSplit() {
    if (this.split) { const l = this.viewers.get(this.doc.id); this.closeSplit(); l.fitWidth(); return; }
    if (!this.doc) return toast('Bitte zuerst ein Dokument öffnen.', true);
    const left = this.viewer;
    const v = (this.split = new Viewer(this, this.doc));
    this.input.attach(v);
    v.el.classList.add('split-view');
    const bar = (this.splitBar = h('div.split-bar', { title: 'Ziehen: Breite ändern · Doppelklick: beenden', ondblclick: () => this.toggleSplit() }));
    const ws = this.workspace;
    bar.onpointerdown = (e) => {
      bar.setPointerCapture(e.pointerId);
      bar.onpointermove = (ev) => { const r = ws.getBoundingClientRect(); ws.style.setProperty('--split', clamp(((ev.clientX - r.left) / r.width) * 100, 15, 85) + '%'); this.updateStatus(); };
      bar.onpointerup = bar.onpointercancel = () => { bar.onpointermove = null; };
    };
    ws.append(v.el, bar);
    ws.classList.add('split');
    this.addSplitNav();
    this.updateToolClasses();
    this.focusViewer(left);
    requestAnimationFrame(() => {
      const cur = left.current;
      left.fitWidth(); v.fitWidth();
      left.scrollToPage(cur);
      v.scrollToPage(cur + 1);
    });
  }

  closeSplit() {
    if (!this.split) return;
    const s = this.split, main = this.viewers.get(s.doc.id);
    if (this.viewer === s) this.focusViewer(main);
    this.split = null;
    s.destroy();
    this.splitBar.remove();
    this.workspace.classList.remove('split');
    this.splitNav?.remove();
    this.splitNav = null;
    this.pageNav?.classList.remove('split-nav');
    this.updateStatus();
    main?.el.classList.remove('focus-side');
  }

  toggleRuler() {
    this.ruler.toggle();
    this.rulerBtn?.classList.toggle('active', this.ruler.on);
  }

  onDocDirty(doc) {
    this.scheduleAutosave(doc);
    clearTimeout(this.tabT);
    this.tabT = setTimeout(() => this.renderTabs(), 50);
    if (doc === this.doc) this.updateUndo();
  }

  /** Automatisch speichern – nur Dateien, die schon einen Speicherort haben */
  scheduleAutosave(doc) {
    clearTimeout(doc.autosaveT);
    const s = this.settings;
    const mode = autosaveMode(s);
    if (mode === 'off' || !doc.dirty || doc.locked || !doc.path || doc.path.startsWith('download:') || !platform.isTauri) return;
    doc.autosaveT = setTimeout(() => {
      if (!this.docs.includes(doc) || !doc.dirty) return;
      if (this.input.drag) return this.scheduleAutosave(doc); // nicht mitten im Strich; offene Textfelder speichert save() mit
      this.save(doc, false, false, true);
    }, mode === 'instant' ? 400 : (s.autosaveSeconds || 30) * 1000); // sofort: kurz warten, damit zusammenhängende Schritte ein Speichern sind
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
    this.placeDocTabs();
    // Fenstertitel: * = ungespeicherte Änderungen (renderTabs läuft bei jeder Änderung, beim Speichern und Wechseln)
    const d = this.doc, t = d ? `${d.dirty ? '*' : ''}${d.name} – Inkora` : 'Inkora';
    if (t !== this.winTitle) platform.setWindowTitle(this.winTitle = t);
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
          if ((await this.openFile({ name: r.name, path: r.path })) === false) { this.removeRecent(r.path); this.renderStart(); }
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
      { label: 'Neue endlose Seite…', icon: 'Infinity', onclick: () => F.newNotebookDialog(this, true) },
      { label: 'Dateien zusammenfassen…', icon: 'Combine', onclick: () => F.mergeFiles(this) },
      '-',
      ...patternList(this.settings).map((k) => ({ label: 'Notizbuch: ' + patternLabel(k), icon: 'NotebookPen', onclick: () => this.newNotebook(k) })),
    ]);
  }

  getRecent() { try { return JSON.parse(localStorage.getItem('inkora.recent') || '[]'); } catch { return []; } }
  /** Zuletzt gelesene Seite je Datei (Einstellungen → Allgemein → „Auf der zuletzt offenen Seite starten“) */
  rememberPage(doc) {
    const v = this.viewers.get(doc.id);
    if (!doc.path || !v) return;
    const m = JSON.parse(localStorage.getItem('inkora.lastPage') || '{}');
    delete m[doc.path];
    if (v.current > 0) m[doc.path] = v.current;
    const keys = Object.keys(m);
    for (const k of keys.slice(0, Math.max(0, keys.length - 200))) delete m[k]; // älteste zuerst raus
    localStorage.setItem('inkora.lastPage', JSON.stringify(m));
  }
  resumePage(doc) {
    const i = doc.path && this.settings.resumePage !== false && JSON.parse(localStorage.getItem('inkora.lastPage') || '{}')[doc.path];
    const v = this.viewers.get(doc.id);
    if (i > 0 && v) setTimeout(() => v.scrollToPage(Math.min(i, doc.pages.length - 1)), 120); // nach dem Einpassen der Breite (addDoc)
  }

  addRecent(path, name) {
    const r = this.getRecent().filter((x) => x.path !== path);
    r.unshift({ path, name, t: Date.now() });
    localStorage.setItem('inkora.recent', JSON.stringify(r.slice(0, 20)));
  }
  removeRecent(path) { localStorage.setItem('inkora.recent', JSON.stringify(this.getRecent().filter((x) => x.path !== path))); }

  /* ================= Speichern / Drucken ================= */
  async save(doc = this.doc, saveAs = false, flatten = false, quiet = false) {
    if (!doc) return false;
    if (doc.locked) { if (!quiet) toast(PROTECTED, true, 6000); return false; }
    if (this.viewer?.editing) { if (quiet) this.text.flush(doc); else this.text.finish(); } // automatisch: Textfeld bleibt offen
    if (flatten && !(await F.askEndless(this, doc))) return false;
    let path = flatten ? null : doc.path;
    if (!path || saveAs) {
      const base = doc.name.replace(/\.pdf$/i, '') + (flatten && this.settings.exportNameFlat !== false ? ` (${fileWord('flach')})` : '') + '.pdf';
      path = await platform.pickSavePath(base, 'pdf', 'PDF-Dokument', this.startDir('export'));
      if (!path) return false;
    }
    const status = document.getElementById('st-msg');
    const rev0 = doc.rev;
    try {
      status.textContent = 'Speichere …';
      const bytes = await buildPdf(doc, {
        flatten,
        split: F.endlessSplit(this),
        tiles: this.settings.endlessTiles,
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
      if (quiet) { const msg = tr('Automatisch gespeichert ✓'); status.textContent = msg; setTimeout(() => { if (status.textContent === msg) status.textContent = ''; }, 3000); }
      else toast(flatten ? 'Exportiert ✓' : 'Gespeichert ✓');
      this.renderTabs();
      return true;
    } catch (e) {
      if (e === platform.NOT_ALLOWED && !saveAs) { status.textContent = ''; return quiet ? false : this.save(doc, true, flatten); } // Datei nie selbst gewählt: Speicherort erfragen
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
      tabs: {
        file: ['file:open', 'file:save', 'file:export', 'file:print'],
        start: ['select', 'hand', 'pen', 'highlighter', 'eraser', 'text', '|', 'lasso', 'textmark', 'textselect', '|', 'laser'],
        draw: ['line', 'arrow', 'rect', 'ellipse', 'polygon', '|', 'fill', 'measure', 'ruler', 'guides'],
        insert: ['note', 'stamp', 'image', 'math', '|', 'snapshot'],
        pages: ['page:nav', 'page:add', 'page:pick', 'page:rotate', 'page:pattern', 'page:del', 'page:doc'],
        view: ['zoom:out', 'zoom:label', 'zoom:in', 'zoom:width', 'zoom:page', '|', 'zoom', '|', 'view:sidebar', 'view:menu', 'view:split', 'view:present'],
      },
      headL: [],
      head: ['undo', 'redo'],
      sub: ['opts', '|', 'fav'],
      bottomL: [],
      bottom: [],
    };
  }

  /** Liste zu einem Namen: 'tab:start', 'sub', 'bottom' */
  layoutList(name, L = this.layout) { return name.startsWith('tab:') ? L.tabs[name.slice(4)] : L[name]; }
  /** Reiter in der vom Nutzer gewählten Reihenfolge (neue Reiter hinten) */
  get ribbonTabs() { const o = this.settings.ribbonTabOrder || []; const at = (id) => { const i = o.indexOf(id); return i < 0 ? 100 + RIBBON_TABS.findIndex(([t]) => t === id) : i; }; return [...RIBBON_TABS].sort((a, b) => at(a[0]) - at(b[0])); }
  get ribbonTab() { const t = this.settings.ribbonTab; return RIBBON_TABS.some(([id]) => id === t) ? t : 'start'; }

  /** Gespeicherte Anordnung, ergänzt um neue / bereinigt um unbekannte Einträge */
  ribbonLayout(items) {
    const def = this.defaultRibbonLayout();
    const L = this.settings.toolbarLayout;
    if (!L?.tabs || !L?.sub) return def; // auch: Anordnung aus der Zeit vor den Reitern
    const seen = new Set();
    const ok = (k) => k === '|' || (items[k] && !seen.has(k) && seen.add(k));
    const out = { tabs: {}, headL: (L.headL || []).filter(ok), head: (L.head || []).filter(ok), sub: L.sub.filter(ok), bottomL: (L.bottomL || []).filter(ok), bottom: (L.bottom || []).filter(ok) };
    for (const [id] of RIBBON_TABS) out.tabs[id] = (L.tabs[id] || []).filter(ok);
    // neue Symbole (z. B. nach einem Update) an ihren Standardplatz
    for (const [id] of RIBBON_TABS) for (const k of def.tabs[id]) if (k !== '|' && items[k] && !seen.has(k)) { seen.add(k); out.tabs[id].push(k); }
    for (const k of def.sub) if (k !== '|' && !seen.has(k)) out.sub.push(k);
    for (const k of def.head) if (!seen.has(k)) { seen.add(k); out.head.push(k); } // Rückgängig/Wiederholen (früher fest)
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
      { label: 'Nur bestimmte Seiten exportieren…', icon: 'Files', onclick: () => F.exportPagesDialog(this) },
    ])), 'Export'));
    add('undo', 'g:undo', this.undoBtn);
    add('redo', 'g:undo', this.redoBtn);
    add('file:print', 'g:file', B('Printer', 'Drucken (Strg+P)', () => this.print(), 'Drucken'));
    for (const t of [...TOOLS, ...TOOLS2]) add(t[0], t[0], this.toolBtns[t[0]]);
    add('image', 'image', B('ImagePlus', 'Bild einfügen', (e) => this.imageMenu(e.currentTarget), 'Bild'));
    add('math', 'math', B('Sigma', 'Formel, Wertetabelle, Wahrheitstabelle, KV-Diagramm, Funktionsgraph einfügen', (e) => this.mathMenu(e.currentTarget), 'Mathe'));
    this.rulerBtn = B('PencilRuler', 'Lineal (U) – Lineal, Geodreieck oder Kreis (umschalten auf der Form): Striche an der Kante folgen ihr', () => this.toggleRuler(), 'Lineal');
    this.rulerBtn.classList.toggle('active', !!this.ruler?.on);
    add('ruler', 'ruler', this.rulerBtn);
    this.guidesBtn = B('Grid3x3', 'Hilfslinien ein/aus (Strg+H) – Abstand und Farbe dann in der unteren Leiste', () => this.toggleView('showGuides'), 'Hilfslinien');
    this.guidesBtn.classList.toggle('active', !!this.showGuides);
    add('guides', 'guides', this.guidesBtn);
    if (this.settings.pageNav === 'top') add('page:nav', 'page:nav', this.pageNav);
    add('page:add', 'g:pages', B('FilePlus', 'Seite einfügen', menuAt((x, y) => this.doc && this.pages.newPageMenu(x, y, this.viewer.current + 1)), 'Seite +'));
    add('page:pick', 'g:pages', B('FileSearch', 'Einzelne Seiten aus einer anderen PDF auswählen und nach der aktuellen Seite einfügen', () => this.doc ? this.pages.insertPdfPages(this.viewer.current + 1) : toast('Bitte zuerst ein Dokument öffnen.', true), 'Aus PDF'));
    add('page:rotate', 'g:pages', B('RotateCw', 'Aktuelle Seite drehen', () => this.doc && this.pages.rotate([this.viewer.current]), 'Drehen'));
    add('page:pattern', 'g:pages', B('Grid3x3', 'Seitenhintergrund ändern (liniert, kariert …) – das Geschriebene bleibt', menuAt((x, y) => this.doc && this.pages.changePattern(this.viewer.current, x, y)), 'Hintergrund'));
    add('page:del', 'g:pages', B('FileX', 'Aktuelle Seite löschen', () => this.doc && this.pages.remove([this.viewer.current]), 'Seite −'));
    add('page:doc', 'g:pages', B('FileCog', 'Dokument: PDFs einfügen, extrahieren, Kopf-/Fußzeilen, Wasserzeichen, Seitenzahlen, Anhänge', (e) => this.docMenu(e.currentTarget), 'Dokument'));
    add('zoom:out', 'g:zoom', B('ZoomOut', 'Verkleinern (Strg −)', () => this.zoomBy(1 / 1.2)));
    add('zoom:label', 'g:zoom', this.zoomLabel);
    add('zoom:in', 'g:zoom', B('ZoomIn', 'Vergrößern (Strg +)', () => this.zoomBy(1.2)));
    add('zoom:width', 'g:zoom', B('MoveHorizontal', 'Seitenbreite (Strg+1)', () => this.viewer?.fitWidth(), 'Breite'));
    add('zoom:page', 'g:zoom', B('Maximize', 'Ganze Seite (Strg+0)', () => this.viewer?.fitPage(), 'Seite'));
    add('view:sidebar', 'g:view', B('PanelLeft', 'Seitenleiste (Strg+B)', () => this.sidebar.toggle(), 'Leiste'));
    add('view:menu', 'g:view', B('Eye', 'Ansicht: Seiten-Layout, Hilfslinien, Anmerkungen verstecken, Vollbild', (e) => this.viewMenu(e.currentTarget), 'Ansicht'));
    add('view:split', 'g:view', B('Columns2', 'Geteilte Ansicht: zwei Stellen des Dokuments nebeneinander', () => this.toggleSplit(), 'Teilen'));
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
    const hk = this.settings.hotkeys || {};
    for (const [k, ic, title, label] of [...TOOLS, ...TOOLS2]) {
      const own = hk['tool:' + k]; // eigenes Tastenkürzel im QuickInfo zeigen
      this.toolBtns[k] = iconBtn(ic, own === undefined ? title : title.replace(/ \(.\)/, own ? ` (${own})` : ''), () => this.setTool(k), { label });
    }
    // Rechtsklick auf den Laserpointer: immer sichtbar oder nur beim Drücken
    this.toolBtns.laser.title += ' – Rechtsklick: immer aktiv / nur beim Drücken';
    this.toolBtns.laser.oncontextmenu = (e) => {
      e.preventDefault(); e.stopPropagation();
      const set = (m) => { this.settings.laserMode = m; this.saveSettings(); this.setTool('laser'); };
      const cur = this.settings.laserMode === 'always' ? 'always' : 'press';
      menu(e.clientX, e.clientY, [
        { label: (cur === 'always' ? '✓ ' : '') + 'Immer aktiv (folgt Maus und Stift)', onclick: () => set('always') },
        { label: (cur === 'press' ? '✓ ' : '') + 'Nur beim Drücken / Aufsetzen des Stifts', onclick: () => set('press') },
      ]);
    };
    this.buildPageNav();
    this.favGroup = h('div.group.fav-group');
    this.optsGroup = h('div.group.opts-group');
    this.zoomLabel = h('span.zoom-label', { title: 'Zoom', onclick: (e) => this.zoomMenu(e.currentTarget) }, '100 %');
    const items = this.ribbonItems();
    const L = (this.layout = this.ribbonLayout(items));
    this.buildRibbonTabs(hid);
    const flat = this.settings.ribbonTabs === false;
    for (const id of Object.keys(BARS)) {
      const bar = document.getElementById(id);
      if (!bar) continue; // rt-left/rt-right fehlen ohne Reiter
      bar.innerHTML = '';
      const names = BARS[id] ? [BARS[id]] : flat ? ['head', ...this.ribbonTabs.map(([t]) => 'tab:' + t)] : ['tab:' + this.ribbonTab];
      for (const name of names) {
      if (bar.lastElementChild) bar.append(h('div.sep'));
      this.layoutList(name, L).forEach((k, i) => {
        const x = k === '|' ? null : items[k];
        if (k !== '|' && !x) return;
        if (x && (hid.has(k) || hid.has(x.g))) return;
        const el = x ? x.el : h('div.sep');
        el.dataset.rk = k; el.dataset.ri = i; el.dataset.rb = name;
        bar.append(el);
      });
      }
      if (!edit) { // doppelte / randständige Trennlinien weglassen
        let prevSep = true;
        for (const el of [...bar.children]) { const s = el.classList.contains('sep'); if (s && prevSep) el.remove(); prevSep = s; }
        if (bar.lastElementChild?.classList.contains('sep')) bar.lastElementChild.remove();
      }
    }
    const sub = document.getElementById('subbar');
    if (edit) {
      sub.append(h('div.ribbon-edit-bar', {},
        h('span', {}, 'Symbole ziehen – auf einen anderen Reiter, in eine Leiste oder neben die Reiter. Reiter anklicken = wechseln, seitlich ziehen = umsortieren'),
        h('button.btn', { onclick: () => { this.layout.tabs[this.ribbonTab].push('|'); this.saveRibbonLayout(); } }, '+ Trennlinie'),
        h('button.btn', { onclick: () => { this.settings.toolbarLayout = null; this.settings.ribbonTabOrder = null; this.saveSettings(); this.buildRibbon(); this.updateUndo(); } }, 'Zurücksetzen'),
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
    this.placeDocTabs();
  }

  /** Dateileiste oben oder unter den Werkzeugen; bei „auto“ mit nur einer Datei ausgeblendet –
   *  ihre Knöpfe (Einstellungen, Neu, Design) wandern dann in die Reiterzeile bzw. Werkzeugleiste */
  placeDocTabs() {
    const s = this.settings, bar = document.getElementById('tabbar');
    // einmal merken: beim Neuaufbau der Reiterzeile fallen sie kurz aus dem Dokument
    const [prefs, add, design] = (this.docBtns ??= ['btn-prefs', 'tab-new', 'btn-settings'].map((id) => document.getElementById(id)));
    const below = s.docTabsPos === 'below';
    document.getElementById('app').insertBefore(bar, document.getElementById(below ? 'body' : 'ribbon-tabs'));
    document.body.classList.toggle('doc-tabs-below', below);
    bar.hidden = s.docTabs === 'auto' && this.docs.length <= 1;
    if (!bar.hidden) {
      bar.prepend(prefs);
      document.getElementById('tabs').after(add);
      bar.append(design);
      return;
    }
    const flat = s.ribbonTabs === false, row = document.getElementById('ribbon-tabs');
    (flat ? document.getElementById('ribbon') : row.querySelector('.rt-l')).prepend(prefs, add);
    (flat ? document.getElementById('ribbon') : row.querySelector('.rt-r')).append(design);
  }

  /** Reiterzeile über der Werkzeugleiste; rechts Rückgängig/Wiederholen */
  buildRibbonTabs(hid) {
    const row = document.getElementById('ribbon-tabs');
    const cur = this.ribbonTab;
    row.hidden = this.settings.ribbonTabs === false;
    if (row.hidden) return row.replaceChildren();
    row.replaceChildren(
      h('div.rt-side.rt-l', {}, h('div#rt-left')),
      h('div.rt-mid', {}, ...this.ribbonTabs.map(([id, label]) => {
        const b = h('button.ribbon-tab' + (id === cur ? '.active' : ''), { type: 'button', 'data-tab': id,
          onclick: () => { if (b.dragged || this.ribbonTab === id) return; this.settings.ribbonTab = id; this.saveSettings(); this.buildRibbon(); } }, label);
        if (this.ribbonEdit) this.dragTab(b);
        return b;
      })),
      h('div.rt-side.rt-r', {}, h('div#rt-right')),
    );
  }

  /** Anordnen-Modus: Reiter seitlich ziehen = Reihenfolge ändern (ohne Bewegung bleibt es ein Klick) */
  dragTab(b) {
    b.style.touchAction = 'none';
    b.onpointerdown = (e) => {
      if (e.button !== 0) return;
      b.dragged = false;
      const move = (ev) => {
        if (!b.dragged && Math.abs(ev.clientX - e.clientX) < 6) return;
        b.dragged = true; b.classList.add('rk-dragging');
        const over = document.elementsFromPoint(ev.clientX, ev.clientY).find((n) => n.classList?.contains('ribbon-tab'));
        if (!over || over === b) return;
        const r = over.getBoundingClientRect();
        over.parentNode.insertBefore(b, ev.clientX < r.left + r.width / 2 ? over : over.nextSibling);
      };
      const up = () => {
        window.removeEventListener('pointermove', move);
        b.classList.remove('rk-dragging');
        if (!b.dragged) return;
        this.settings.ribbonTabOrder = [...b.parentNode.children].map((n) => n.dataset.tab);
        this.saveSettings();
        setTimeout(() => this.buildRibbon()); // nach dem Klick, den das Loslassen auslöst
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up, { once: true });
    };
  }

  /** Seitenwechsel ‹ 3 / 12 › – unten in der Statusleiste oder oben in der Werkzeugleiste */
  buildPageNav() {
    for (const n of document.querySelectorAll('#statusbar .page-nav')) n.remove();
    const pos = this.settings.pageNav || 'bottom';
    this.pageNav = this.makePageNav(() => (this.split ? this.viewers.get(this.split.doc.id) : this.viewer));
    this.splitNav = null;
    if (pos.startsWith('bottom')) {
      this.pageNav.classList.add(pos);
      document.getElementById('statusbar').append(this.pageNav);
      if (this.split) this.addSplitNav();
    }
  }

  /** ‹ 3 / 12 › für die Ansicht, die viewerOf() liefert */
  makePageNav(viewerOf) {
    const go = (i) => { const v = viewerOf(); if (v) { this.focusViewer(v); v.scrollToPage(clamp(i, 0, v.doc.pages.length - 1)); } };
    const inp = h('input.mini', { type: 'number', min: 1, title: 'Seite eingeben und Enter drücken',
      onfocus: () => inp.select(),
      onchange: () => { if (+inp.value >= 1) go(Math.round(+inp.value) - 1); else this.updateStatus(); },
      onkeydown: (e) => { e.stopPropagation(); if (e.key === 'Enter') { inp.blur(); viewerOf()?.el.focus({ preventScroll: true }); } } });
    // Springen zur vorigen / nächsten Seite mit eigenen Anmerkungen (Gezeichnetes, Text …): Stift-Symbol in Akzentfarbe
    const annotBtn = (dir, title) => {
      const b = h('button.icon-btn.small.annot-jump', { type: 'button', title, onclick: () => { const i = this.annotPage(viewerOf(), dir); if (i != null) go(i); } },
        dir < 0 ? icon('ArrowLeft') : null, icon('PenLine'), dir > 0 ? icon('ArrowRight') : null);
      return b;
    };
    const nav = h('div.page-nav', {}, annotBtn(-1, 'Zurück zur letzten Anmerkung'), h('div.sep'),
      iconBtn('ChevronLeft', 'Vorherige Seite (Pfeil links)', () => go((viewerOf()?.current ?? 0) - 1), { small: true }), inp, h('span.total'), iconBtn('ChevronRight', 'Nächste Seite (Pfeil rechts)', () => go((viewerOf()?.current ?? 0) + 1), { small: true }),
      h('div.sep'), annotBtn(1, 'Vor zur nächsten Anmerkung'));
    nav.input = inp;
    nav.viewerOf = viewerOf;
    return nav;
  }

  /** Index der nächsten Seite in Richtung dir (±1) mit eigenen Anmerkungen, sonst null */
  annotPage(v, dir) {
    const pages = v?.doc.pages || [];
    for (let i = (v?.current ?? 0) + dir; i >= 0 && i < pages.length; i += dir) if (pages[i].annots.length) return i;
    return null;
  }

  /** Geteilte Ansicht: zweiter Seitenwechsel unten für die rechte Hälfte */
  addSplitNav() {
    if (!this.pageNav?.isConnected || this.settings.pageNav === 'top') return;
    this.splitNav = this.makePageNav(() => this.split);
    this.splitNav.classList.add('split-nav');
    this.pageNav.classList.add('split-nav');
    document.getElementById('statusbar').append(this.splitNav);
  }

  mathMenu(anchor) {
    const r = anchor.getBoundingClientRect();
    if (!this.viewer) return toast('Bitte zuerst ein Dokument öffnen.', true);
    const M = (fn) => () => import('./math.js').then(fn);
    menu(r.left, r.bottom + 4, [
      { label: 'Formel…', icon: 'Sigma', onclick: M((m) => m.formulaDialog(this)) },
      { label: 'Wertetabelle…', icon: 'Table', onclick: M((m) => m.valueTableDialog(this)) },
      { label: 'Wahrheitstabelle…', icon: 'Binary', onclick: M((m) => m.kvDialog(this, 'truth')) },
      { label: 'KV-Diagramm…', icon: 'Grid2x2', onclick: M((m) => m.kvDialog(this, 'kv')) },
      '-',
      { label: 'Funktionsgraph…', icon: 'ChartSpline', onclick: M((m) => m.graphDialog(this)) },
      { label: 'Koordinatensystem (selbst zeichnen)…', icon: 'ChartNoAxesCombined', onclick: M((m) => m.graphDialog(this, true)) },
    ]);
  }

  saveRibbonLayout() {
    this.settings.toolbarLayout = structuredClone(this.layout);
    this.saveSettings();
    this.buildRibbon();
  }

  setRibbonEdit(on) {
    this.ribbonEdit = on;
    this.buildRibbon();
    this.updateUndo();
    if (on) toast('Symbole mit der Maus oder dem Stift an die gewünschte Stelle ziehen. Trennlinie aus der Leiste ziehen = entfernen.');
  }

  /** Im Anordnen-Modus: Symbol greifen und an neue Stelle (auch andere Leiste) ziehen */
  bindRibbonDrag() {
    for (const id of Object.keys(BARS)) {
      if (id === 'rt-left') continue; // liegt wie rt-right in der Reiterzeile: deren Zuhörer reicht
      const bar = document.getElementById(id === 'rt-right' ? 'ribbon-tabs' : id); // rt-right wird bei jedem Aufbau neu erzeugt
      // Leisten-Menü nur auf freier Fläche; auf Symbolen gilt deren eigener Rechtsklick (z. B. Favorit entfernen)
      bar.oncontextmenu = (e) => { e.preventDefault(); if (!e.target.closest('button, input, select, .width-dot, .zoom-label, .swatch')) this.ribbonMenu(e.clientX, e.clientY); };
      bar.addEventListener('click', (e) => { if (this.ribbonEdit && !e.target.closest('.ribbon-edit-bar, .ribbon-tab')) { e.preventDefault(); e.stopPropagation(); } }, true);
      bar.addEventListener('pointerdown', (e) => {
        if (!this.ribbonEdit || e.button !== 0 || e.target.closest('.ribbon-edit-bar')) return;
        const el = e.target.closest('[data-rk]');
        if (!el) return;
        e.preventDefault(); e.stopPropagation();
        const from = { arr: el.dataset.rb, i: +el.dataset.ri };
        const r0 = el.getBoundingClientRect();
        const ghost = el.cloneNode(true);
        ghost.classList.add('rk-ghost');
        Object.assign(ghost.style, { width: r0.width + 'px', height: r0.height + 'px' });
        document.body.append(ghost);
        el.classList.add('rk-dragging');
        const mark = h('div.rk-mark');
        let target = null, tabHead = null;
        const move = (ev) => {
          ghost.style.left = ev.clientX - r0.width / 2 + 'px';
          ghost.style.top = ev.clientY - r0.height / 2 + 'px';
          const under = document.elementsFromPoint(ev.clientX, ev.clientY);
          const head = under.find((n) => n.classList?.contains('ribbon-tab'));
          tabHead?.classList.remove('rk-drop'); tabHead = null;
          if (head) { // auf einen Reiter: dort ans Ende
            mark.remove();
            tabHead = head; head.classList.add('rk-drop');
            const arr = 'tab:' + head.dataset.tab;
            target = { arr, i: this.layoutList(arr).length };
            return;
          }
          const b = under.find((n) => n.id in BARS);
          if (!b) { mark.remove(); target = null; return; }
          let before = null;
          for (const k of b.querySelectorAll(':scope > [data-rk]')) {
            if (k === el) continue;
            const r = k.getBoundingClientRect();
            if (ev.clientY < r.top || (ev.clientY <= r.bottom && ev.clientX < r.left + r.width / 2)) { before = k; break; }
          }
          // ohne Reiter liegen mehrere Listen in einer Leiste: Liste des Nachbarn nehmen
          const arr = before?.dataset.rb || [...b.querySelectorAll(':scope > [data-rk]')].pop()?.dataset.rb || BARS[b.id] || 'tab:' + this.ribbonTab;
          target = { arr, i: before ? +before.dataset.ri : this.layoutList(arr).length };
          if (before) { if (mark.nextSibling !== before) b.insertBefore(mark, before); }
          else if (mark.parentNode !== b || mark.nextElementSibling?.matches('[data-rk]')) b.insertBefore(mark, b.querySelector(':scope > .ribbon-edit-bar'));
        };
        const up = () => {
          window.removeEventListener('pointermove', move);
          ghost.remove(); mark.remove(); el.classList.remove('rk-dragging'); tabHead?.classList.remove('rk-drop');
          const src = this.layoutList(from.arr);
          const key = src[from.i];
          if (!target) { if (key === '|') { src.splice(from.i, 1); this.saveRibbonLayout(); } return; }
          const dst = this.layoutList(target.arr);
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
      { label: 'Einzelne Seiten aus PDF nach dieser Seite einfügen…', icon: 'FileSearch', onclick: () => P.insertPdfPages(cur + 1) },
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
      { label: 'Geteilt (zwei Stellen unabhängig)', icon: chk(!!this.split) || 'Columns2', kbd: 'Strg+5', onclick: () => this.toggleSplit() },
      '-',
      { label: 'Lineal', icon: chk(this.ruler.on) || 'PencilRuler', kbd: 'U', onclick: () => this.toggleRuler() },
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
    for (const v of this.allViewers()) v.applyView();
    this.viewer?.fitWidth();
  }

  toggleView(key, on = !this[key]) {
    this[key] = on;
    for (const v of this.allViewers()) v.applyView();
    this.guidesBtn?.classList.toggle('active', !!this.showGuides);
    this.renderToolOpts(); // Abstand/Farbe der Hilfslinien in der unteren Leiste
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
        Object.assign(this.toolOpts[f.tool] ||= {}, checkOpts(f.opts));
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
    if (!(this.usedTools ||= new Set()).has(t)) { this.usedTools.add(t); T.track('tool_used', { tool: t }); } // je Werkzeug einmal pro Sitzung
    if (this.viewer?.editing && t !== 'text') this.text.finish();
    if (t !== 'polygon') this.input?.finishPoly();
    this.tool = t;
    for (const [k, b] of Object.entries(this.toolBtns || {})) b.classList.toggle('active', k === t);
    this.markPresentTool();
    this.input.ring?.remove(); // Radierer-Kreis
    if (t !== 'select') this.viewer?.clearSelection();
    if (t !== 'laser' && !this.presentLaser) this.laser.clear();
    this.renderToolOpts();
    this.text?.syncBar();
    this.updateToolClasses();
  }

  updateToolClasses() {
    const cur = cursorFor(this.tool, this.toolOpts[this.tool], this.settings, this.viewer?.scale || 1);
    for (const v of this.allViewers()) {
      if (cur) v.el.style.setProperty('--cur', cur); else v.el.style.removeProperty('--cur');
      v.el.style.setProperty('--cur-er', cursorFor('eraser', this.toolOpts.eraser, this.settings, this.viewer?.scale || 1) || 'none');
      v.el.classList.toggle('tool-draw', DRAW_TOOLS.has(this.tool));
      v.el.classList.toggle('tool-text', TEXT_TOOLS.has(this.tool));
      v.el.classList.toggle('tool-zoom', this.tool === 'zoom');
      v.el.classList.toggle('tool-laser', this.tool === 'laser');
      v.el.classList.toggle('laser-press', this.settings.laserMode !== 'always');
      v.el.classList.toggle('pan', this.tool === 'hand' || this.input.spaceDown);
      v.el.classList.toggle('pen-only', !!this.settings.penOnly);
    }
  }

  /** Optionen (Farben, Breiten) des aktiven Werkzeugs bzw. der Auswahl */
  renderToolOpts() {
    this.renderToolOptsFor();
    if (this.showGuides && this.optsGroup) this.optsGroup.append(...this.guideOpts());
  }

  /** Abstand und Farbe der Hilfslinien, solange sie eingeblendet sind (hinter den Werkzeug-Optionen) */
  guideOpts() {
    const s = this.settings;
    const apply = () => { this.saveSettings(); for (const v of this.allViewers()) v.applyView(); };
    const sw = h('button.swatch.active', { style: { background: s.guideColor }, title: 'Farbe der Hilfslinien', onclick: () => {
      const r = sw.getBoundingClientRect();
      const m = menu(r.left, r.bottom + 4, [colorPicker(s.guideColor, (c) => { m.close(); s.guideColor = c; sw.style.background = c; apply(); }, 'Übernehmen')]);
    } });
    return [h('div.sep'), icon('Grid3x3'), numCombo(s.guideSpacing, [2, 5, 10, 15, 20, 25], (v) => { s.guideSpacing = v; apply(); }, 'Abstand der Hilfslinien in mm', { min: 1, max: 100 }).el,
      h('span', { style: { color: 'var(--muted)', fontSize: '12px', margin: '0 8px 0 4px' } }, 'mm'), sw];
  }

  renderToolOptsFor() {
    const g = this.optsGroup;
    if (!g) return;
    g.innerHTML = '';
    this.updateToolClasses(); // Cursor folgt Farbe und Breite
    const sel = this.viewer?.selectedAnnots() || [];
    const t = this.tool;
    const target = t === 'select' && sel.length ? 'sel' : t;
    const o = this.toolOpts[t] || {};
    const showColors = target === 'sel' ? sel.some((a) => a.color || a.type === 'text') : ['text', 'pen', 'highlighter', 'line', 'arrow', 'rect', 'ellipse', 'stamp', 'textmark', 'polygon', 'measure', 'fill'].includes(t);
    const hlPal = t === 'highlighter' || (t === 'textmark' && (o.style || 'highlight') === 'highlight');
    if (t === 'note') {
      for (const c of NOTE_COLORS) g.append(h('button.swatch' + (o.color === c ? '.active' : ''), { style: { background: c }, title: c, onclick: () => { o.color = c; this.saveToolOpts(); this.renderToolOpts(); } }));
      return;
    }
    if (showColors) {
      const pal = hlPal ? this.settings.hlPalette : this.settings.palette;
      const cur = target === 'sel' ? sel[0].color ?? sel[0].fg ?? '#000000' : t === 'text' ? this.settings.textColor || '#000000' : o.color;
      const key = hlPal ? 'hlPalette' : 'palette';
      for (const c of pal) {
        const b = h('button.swatch' + (cur === c ? '.active' : ''), {
          style: { background: c }, title: c + ' – ziehen: anordnen · Rechtsklick: ändern, entfernen',
          onclick: () => { if (!b.dragged) this.applyColor(c); },
          oncontextmenu: (e) => { e.preventDefault(); this.swatchMenu(e, key, pal.indexOf(c)); },
        });
        this.dragSwatch(b, '.swatch:not(.add)', (nodes) => { this.settings[key] = nodes.map((n) => n.title.split(' ')[0]); this.saveSettings(); this.renderToolOpts(); });
        g.append(b);
      }
      const add = (c) => {
        const p = this.settings[key];
        if (!p.includes(c)) {
          if (p.length >= MAX_COLORS) toast(`Höchstens ${MAX_COLORS} Farben. Entferne zuerst eine (Rechtsklick auf die Farbe).`, true, 4000);
          else { p.push(c); this.saveSettings(); }
        }
        this.applyColor(c);
      };
      g.append(h('button.swatch.add', { title: 'Farbe hinzufügen', onclick: (e) => {
        const r = e.currentTarget.getBoundingClientRect();
        const m = menu(r.left, r.bottom + 4, [colorPicker(cur || '#1971c2', (c) => { m.close(); add(c); })]);
      } }, '+'));
    }
    const wk = target === 'sel' ? (sel.find((a) => a.width) ? (sel.find((a) => a.width).hl ? 'highlighter' : sel.find((a) => a.width).type === 'ink' ? 'pen' : 'line') : null) : WIDTHS[t] ? t : null;
    const widthsFor = wk && (this.settings.widths?.[wk] || WIDTHS[wk]);
    if (widthsFor) {
      const curW = target === 'sel' ? sel.find((a) => a.width)?.width : o.width;
      // eigene Größen: Rechtsklick entfernt, Ziehen ordnet, + speichert die eingetippte Breite
      const store = (list) => { this.settings.widths = { ...this.settings.widths, [wk]: list }; if (!list) delete this.settings.widths[wk]; this.saveSettings(); this.renderToolOpts(); };
      for (const w of widthsFor) {
        const d = Math.max(3, Math.min(20, t === 'eraser' ? w / 3 : t === 'highlighter' ? w / 2 : w * 2.4));
        const b = h('div.width-dot' + (Math.abs((curW || 0) - w) < 0.01 ? '.active' : ''), { title: `Breite ${w} – ziehen: anordnen · Rechtsklick: entfernen`, 'data-w': w,
          onclick: () => { if (!b.dragged) this.applyWidth(w); },
          oncontextmenu: (e) => { e.preventDefault(); menu(e.clientX, e.clientY, [
            { label: 'Größe entfernen', icon: 'Trash2', disabled: widthsFor.length <= 1, onclick: () => store(widthsFor.filter((x) => x !== w)) },
            { label: 'Standardgrößen wiederherstellen', icon: 'RotateCcw', onclick: () => store(null) },
          ]); } },
          h('i', { style: { width: d + 'px', height: d + 'px', background: t === 'eraser' ? 'transparent' : undefined, border: t === 'eraser' ? '1.5px solid currentColor' : undefined } }));
        this.dragSwatch(b, '.width-dot', (nodes) => store(nodes.map((n) => +n.dataset.w)));
        g.append(b);
      }
      const num = h('input.mini', { type: 'number', min: 0.2, max: 100, step: 0.2, value: curW ?? '', title: 'Genaue Breite', onchange: (e) => this.applyWidth(+e.target.value), onkeydown: (e) => e.stopPropagation() });
      g.append(num, iconBtn('Plus', 'Diese Breite als eigene Größe speichern', () => {
        const w = Math.round(+num.value * 10) / 10;
        if (!(w > 0)) return toast('Zuerst eine Breite eintippen.', true);
        if (!widthsFor.some((x) => Math.abs(x - w) < 0.01)) store([...widthsFor, w]);
      }, { small: true }));
    }
    if (t === 'eraser') {
      g.append(h('select.mini', { title: 'Radiermodus', onchange: (e) => { o.mode = e.target.value; this.saveToolOpts(); this.renderToolOpts(); } },
        h('option', { value: 'stroke', selected: o.mode !== 'point' }, 'Ganze Striche'),
        h('option', { value: 'point', selected: o.mode === 'point' }, 'Punktgenau')));
      if (o.mode === 'point') {
        const on = this.settings.eraserSmooth !== false;
        const b = iconBtn('Sparkles', 'Glatte Radierkanten (aus = schneller auf langsamen Geräten)', () => { this.settings.eraserSmooth = !on; this.saveSettings(); this.renderToolOpts(); }, { small: true });
        b.classList.toggle('active', on);
        g.append(b);
      }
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
      const auto = this.settings.textAutoGrow !== false;
      const g2 = iconBtn('MoveHorizontal', 'Automatisch erweitern: Feld wächst beim Schreiben bis zum Seitenrand', () => { this.settings.textAutoGrow = !auto; this.saveSettings(); this.renderToolOpts(); }, { small: true });
      g2.classList.toggle('active', auto);
      const w = h('label.mini-label', { title: auto ? 'Breite neuer Textfelder – erst nach Ausschalten von „Automatisch erweitern“' : 'Breite neuer Textfelder' }, 'Breite',
        h('input.mini', { type: 'number', min: 120, max: 600, step: 10, value: this.settings.textWidth || 320, disabled: auto, style: { width: '58px' },
          onchange: (e) => { this.settings.textWidth = Math.max(120, Math.min(600, +e.target.value || 320)); e.target.value = this.settings.textWidth; this.saveSettings(); },
          onkeydown: (e) => e.stopPropagation() }), 'pt');
      g.append(g2, w, b);
    }
    if (t === 'fill') {
      g.append(h('select.mini', { title: 'Deckkraft der Füllung', onchange: (e) => { o.opacity = +e.target.value; this.saveToolOpts(); } },
        ...[[0.25, 'Zart'], [0.5, 'Mittel'], [0.75, 'Kräftig'], [1, 'Deckend']].map(([v, l]) => h('option', { value: v, selected: o.opacity === v }, l))));
    }
    if (t === 'stamp') {
      g.append(numCombo(o.size, STAMP_SIZES, (s) => { o.size = s; this.saveToolOpts(); }, 'Größe des Stempels', { min: 6, max: 400 }).el);
      const preview = h('button.btn', { title: 'Stempel wählen', onclick: (e) => this.stampMenu(e.currentTarget) }, h('span.stamp-preview' + (o.plain ? '.plain' : ''), { style: { color: o.color, borderColor: o.color } }, stampText(o.text)), ' ▾');
      g.append(preview);
    }
    if (target === 'sel' && sel.every((a) => a.type === 'stamp')) {
      g.append(numCombo(Math.round(sel[0].h), STAMP_SIZES, (s) => this.resizeStamps(sel, s), 'Größe der ausgewählten Stempel', { min: 6, max: 400 }).el);
      g.append(h('button.btn', { title: 'Motiv der ausgewählten Stempel ändern', onclick: (e) => this.stampMenu(e.currentTarget, (s) => this.restamp(sel, s)) }, h('span.stamp-preview' + (sel[0].plain ? '.plain' : ''), { style: { color: sel[0].color, borderColor: sel[0].color } }, stampText(sel[0].text)), ' ▾'));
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

  /** Rechtsklick auf eine Farbe */
  swatchMenu(e, key, i) {
    const pal = this.settings[key];
    const done = () => { this.saveSettings(); this.renderToolOpts(); };
    const move = (to) => { pal.splice(to, 0, pal.splice(i, 1)[0]); done(); };
    const m = menu(e.clientX, e.clientY, [
      { label: 'Farbe ändern…', icon: 'Pipette', onclick: () => {
        const m2 = menu(e.clientX, e.clientY, [colorPicker(pal[i], (c) => { m2.close(); pal[i] = c; done(); }, 'Übernehmen')]);
      } },
      { label: 'Nach links', icon: 'ArrowLeft', disabled: i <= 0, onclick: () => move(i - 1) },
      { label: 'Nach rechts', icon: 'ArrowRight', disabled: i >= pal.length - 1, onclick: () => move(i + 1) },
      '-',
      { label: 'Entfernen', icon: 'Trash2', disabled: pal.length <= 1, onclick: () => { pal.splice(i, 1); done(); } },
    ]);
  }

  /** Farben durch Ziehen anordnen */
  dragSwatch(b, cls, onOrder) {
    b.onpointerdown = (e) => {
      if (e.button !== 0) return;
      b.dragged = false;
      // Fenster statt Pointer-Capture: das Umhängen im DOM würde die Capture beenden
      const move = (ev) => {
        if (ev.pointerId !== e.pointerId) return;
        if (!b.dragged && Math.abs(ev.clientX - e.clientX) < 6) return;
        b.dragged = true;
        b.classList.add('rk-dragging');
        const sibs = [...b.parentNode.querySelectorAll(cls)].filter((s) => s !== b);
        const before = sibs.find((s) => { const r = s.getBoundingClientRect(); return ev.clientX < r.left + r.width / 2; });
        if (before) before.before(b); else sibs[sibs.length - 1]?.after(b);
      };
      const up = (ev) => {
        if (ev.pointerId !== e.pointerId) return;
        removeEventListener('pointermove', move);
        removeEventListener('pointerup', up);
        removeEventListener('pointercancel', up);
        if (!b.dragged) return;
        // Reihenfolge aus der Leiste übernehmen
        const nodes = [...b.parentNode.querySelectorAll(cls)];
        setTimeout(() => onOrder(nodes)); // nach dem click-Ereignis
      };
      addEventListener('pointermove', move);
      addEventListener('pointerup', up);
      addEventListener('pointercancel', up);
    };
  }

  applyColor(c) {
    const v = this.viewer;
    const sel = v?.selectedAnnots() || [];
    if (this.tool === 'select' && sel.length) {
      v.doc.checkpoint();
      for (const a of sel) if ('color' in a && a.type !== 'note') a.color = c; else if (a.type === 'text') a.fg = c;
      v.redrawPage(v.selection.pageId);
    } else if (this.tool === 'text') { // Textfarbe: neue Felder und das gerade offene
      this.settings.textColor = c;
      this.saveSettings();
      if (v?.editing) this.text.setColor(c); // nur markierter bzw. neu getippter Text, nicht die ganze Box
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
    const tile = (s) => h('button.stamp-tile' + (stampText(s.text).length > 11 ? '.wide' : ''), { title: stampText(s.text), onclick: () => { m.close(); apply({ plain: false, ...s }); } }, h('span.stamp-preview', { style: { color: s.color, borderColor: s.color } }, stampText(s.text)));
    const emojis = () => import('./emoji.js').then(({ emojiPicker }) => {
      const m2 = menu(r.left, r.bottom + 4, [emojiPicker((e) => { m2.close(); apply({ text: e, color: o.color, plain: true }); })]);
    });
    const m = menu(r.left, r.bottom + 4, [
      h('div.stamp-grid', {}, [...this.settings.stamps, ...STAMP_MOTIFS].map(tile)),
      '-',
      { label: 'Emoji als Stempel…', icon: 'Smile', onclick: emojis },
      { label: 'Eigenen Stempel anlegen…', icon: 'Plus', onclick: () => this.newStamp() },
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
      if ('plain' in s) a.plain = s.plain || undefined;
      a.w = measureStamp(a.text, a.h, a.plain);
      a.x = cx - a.w / 2; // Mitte bleibt, wo sie war
    }
    v.redrawPage(v.selection.pageId || v.doc.pages[v.current].id);
    v.renderSelection();
    this.renderToolOpts();
  }

  resizeStamps(list, size) {
    const v = this.viewer;
    v.doc.checkpoint();
    for (const a of list) {
      const cx = a.x + a.w / 2, cy = a.y + a.h / 2;
      a.h = size;
      a.w = measureStamp(a.text, size, a.plain);
      a.x = cx - a.w / 2; a.y = cy - size / 2;
    }
    v.redrawPage(v.selection.pageId);
    v.renderSelection();
  }

  async editStampText(viewer, pageId, id) {
    const a = viewer.doc.pageById(pageId).annots.find((q) => q.id === id);
    const txt = h('input.mini', { value: a.text, style: { width: '240px' } });
    const col = h('input', { type: 'color', value: a.color });
    const grid = h('div.stamp-grid', {}, [...this.settings.stamps, ...STAMP_MOTIFS].map((s) => h('button.stamp-tile' + (stampText(s.text).length > 11 ? '.wide' : ''), {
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
      const saved = checkToolOpts(JSON.parse(localStorage.getItem('inkora.tools') || '{}'));
      const o = structuredClone(DEFAULT_TOOL_OPTS);
      for (const k of Object.keys(o)) Object.assign(o[k], saved[k] || {});
      return o;
    } catch { return structuredClone(DEFAULT_TOOL_OPTS); }
  }
  saveToolOpts() { localStorage.setItem('inkora.tools', JSON.stringify(this.toolOpts)); }
  saveSettings() { storeSettings(this.settings); }
  onSettingsChanged() {
    T.applyTelemetry(this.settings);
    this.syncNewTemplate();
    const rk = JSON.stringify([this.settings.hiddenTools, this.settings.tooltips, this.settings.hotkeys, this.settings.pageNav, this.settings.ribbonTabs, this.settings.docTabs, this.settings.docTabsPos]);
    if (rk !== this.ribbonKey) { this.ribbonKey = rk; this.buildRibbon(); this.updateUndo(); }
    this.updateToolClasses();
    this.renderToolOpts();
    for (const v of this.allViewers()) { v.applyView(); v.renderSelection(); }
    if (this.presenting) this.buildPresentBar();
  }

  /** Vorlage für „Neu → Inkora-Notizbuch“ im Dateimanager: leere A4-Seite mit dem Standard-Hintergrund, nur bei Änderung neu */
  async syncNewTemplate() {
    if (!platform.isTauri) return;
    const pat = this.settings.defaultPattern === 'same' ? 'lined' : this.settings.defaultPattern;
    const key = 'v2:' + patternKey(pat);
    if (localStorage.getItem('inkora.newTemplate') === key) return;
    try {
      const doc = Doc.blank(pat, 'A4', 1);
      doc.name = 'Inkora-Notizbuch.pdf';
      await platform.setNewTemplate(await buildPdf(doc, { scale: this.settings.exportScale }));
      localStorage.setItem('inkora.newTemplate', key);
    } catch (e) { console.warn('Vorlage für „Neu“ nicht gesetzt:', e); }
  }

  /* ================= Callbacks vom Viewer ================= */
  onSelectionChanged() { this.renderToolOpts(); }
  onEditingChanged() {}
  onZoomChanged(v) {
    if (v !== this.viewer) return;
    this.updateStatus();
    this.updateToolClasses();
    this.ruler?.update();
  }
  onCurrentPageChanged(v) {
    if (v !== this.viewer) { if (this.splitNav) this.updateStatus(); return; }
    this.updateStatus();
    this.sidebar.markCurrent();
  }
  onPageChanged(doc, pageId, from) {
    if (this.split) for (const v of this.allViewers()) if (v !== from && v.doc === doc) v.refreshPage(pageId);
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
    for (const v of this.allViewers()) if (v.doc === this.doc) v.sync();
    this.sidebar.thumbCache.clear();
    this.sidebar.refresh();
    this.updateStatus();
    this.updateUndo();
  }

  updateStatus() {
    const v = this.viewer;
    const n = v?.doc.pages.length;
    const nav = this.pageNav?.isConnected;
    document.getElementById('st-page').textContent = v && !nav ? `Seite ${v.current + 1} von ${n}` : '';
    for (const p of [this.pageNav, this.splitNav]) {
      if (!p?.isConnected) continue;
      const w = p.viewerOf();
      p.classList.toggle('empty', !w);
      if (document.activeElement !== p.input) p.input.value = w ? w.current + 1 : '';
      p.input.max = w?.doc.pages.length || 1;
      p.querySelector('.total').textContent = w ? '/ ' + w.doc.pages.length : '';
      const [ap, an] = p.querySelectorAll('.annot-jump');
      ap.disabled = this.annotPage(w, -1) == null; an.disabled = this.annotPage(w, 1) == null;
      if (this.splitNav) { // unter die Mitte der jeweiligen Hälfte
        const r = w?.el.getBoundingClientRect(), sb = p.parentNode.getBoundingClientRect();
        if (r) p.style.left = r.left + r.width / 2 - sb.left + 'px';
      } else p.style.left = '';
    }
    const pn = document.querySelector('#present-bar .present-page');
    if (pn && v) pn.textContent = `${v.current + 1} / ${n}`;
    const z = v ? (v.zoom < 0.1 ? +(v.zoom * 100).toFixed(1) : Math.round(v.zoom * 100)).toLocaleString(document.documentElement.lang || 'de') + ' %' : '';
    document.getElementById('st-zoom').textContent = this.zoomLabel?.closest('#st-tools') ? '' : z; // Zoom-Symbol liegt schon unten
    if (this.zoomLabel) this.zoomLabel.textContent = z || '—';
  }
  updateUndo() {
    if (!this.undoBtn) return;
    // im Anordnen-Modus aktiv lassen: deaktivierte Knöpfe lassen sich nicht greifen
    this.undoBtn.disabled = !this.ribbonEdit && !this.doc?.undoStack.length;
    this.redoBtn.disabled = !this.ribbonEdit && !this.doc?.redoStack.length;
  }

  undo() {
    const v = this.viewer;
    if (!v) return;
    if (v.editing) return document.execCommand('undo');
    v.clearSelection();
    if (v.doc.undo()) { for (const w of this.allViewers()) if (w.doc === v.doc) w.sync(); this.sidebar.thumbCache.clear(); this.sidebar.refresh(); this.updateStatus(); }
    this.updateUndo();
  }
  redo() {
    const v = this.viewer;
    if (!v) return;
    if (v.editing) return document.execCommand('redo');
    v.clearSelection();
    if (v.doc.redo()) { for (const w of this.allViewers()) if (w.doc === v.doc) w.sync(); this.sidebar.thumbCache.clear(); this.sidebar.refresh(); this.updateStatus(); }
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
        this.clipPage = page.id;
        // Markierung in die System-Zwischenablage, damit ein älteres Bild dort beim Einfügen nicht gewinnt
        this.clipTag = 'Inkora-Auswahl ' + uid();
        navigator.clipboard?.writeText(this.clipTag).catch(() => { this.clipTag = null; });
        if (name === 'cut') this.cmd('delete');
        break;
      case 'paste': {
        if (!this.clipboard) return;
        const items = JSON.parse(this.clipboard).map((a) => ({ ...a, id: uid() }));
        // Ziel: angeklickte Stelle, sonst neben dem Original, sonst (nicht im Bild) Bildschirmmitte
        const u = unionBox(items.map(bbox));
        const mid = this.viewCenter(u.w, u.h);
        const lc = this.lastClick?.viewer === v && this.lastClick.pageId === mid.page.id ? this.lastClick : null;
        const pg = mid.page;
        const near = this.clipPage === pg.id && Math.abs(u.x - mid.x) * v.scale < v.el.clientWidth / 2 && Math.abs(u.y - mid.y) * v.scale < v.el.clientHeight / 2;
        const to = lc ? { ...u, x: lc.x, y: lc.y } : near ? { ...u, x: u.x + 12, y: u.y + 12 } : { ...u, x: mid.x, y: mid.y };
        items.forEach((a) => transformAnnot(a, u, to));
        v.doc.checkpoint();
        pg.annots = putOnTop(pg.annots, items);
        this.clipboard = JSON.stringify(items);
        this.clipPage = pg.id;
        this.lastClick = null;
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
        page.annots = putOnTop(page.annots, items);
        v.redrawPage(page.id);
        v.setSelection(page.id, items.map((a) => a.id));
        break;
      }
      case 'delete':
        if (!sel.length) return;
        v.doc.checkpoint();
        v.dropParts(sel);
        page.annots = page.annots.filter((a) => !v.selection.ids.has(a.id));
        v.clearSelection();
        v.redrawPage(page.id);
        break;
      case 'front':
      case 'back': {
        if (!sel.length) return;
        v.doc.checkpoint();
        page.annots = restack(page.annots, v.selection.ids, name === 'front');
        // über eine Seitengrenze geteilt: das Gegenstück auf der Nachbarseite genauso
        const parts = sel.flatMap((a) => v.splitParts(a));
        for (const p of new Set(parts.map((q) => q.page))) p.annots = restack(p.annots, new Set(parts.map((q) => q.b.id)), name === 'front');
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
  /** Seite in der Bildschirmmitte + linke obere Ecke, damit eine Box w×hh (pt) dort mittig liegt */
  viewCenter(w = 0, hh = 0) {
    const v = this.viewer;
    const r = v.el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    let best = null, bd = Infinity;
    for (const q of v.views.values()) {
      const p = q.el.getBoundingClientRect();
      if (!p.width) continue;
      const d = Math.hypot(Math.max(p.left - cx, 0, cx - p.right), Math.max(p.top - cy, 0, cy - p.bottom));
      if (d < bd) { bd = d; best = q; }
    }
    const [x, y] = v.toPage(best, cx, cy);
    return { page: v.doc.pageById(best.id), x: clamp(x - w / 2, best.x, Math.max(best.x, best.x + best.w - w)), y: clamp(y - hh / 2, best.y, Math.max(best.y, best.y + best.h - hh)) };
  }

  /** at = {page, x, y} (Ablegen per Maus), sonst mittig im sichtbaren Bereich */
  /** ptW = feste Breite in pt (sonst aus der Bildgröße) */
  async insertImage(dataUrl, at, ptW, fill = false) { // fill: Seite bis auf ~1 cm Rand füllen (Kamera-Dokument)
    const v = this.viewer;
    if (!v) return toast('Bitte zuerst ein Dokument öffnen.', true);
    dataUrl ??= await platform.pickImageDataUrl();
    if (!dataUrl) return;
    const img = new Image();
    img.src = dataUrl;
    await img.decode().catch(() => {});
    const asset = uid();
    v.doc.assets[asset] = dataUrl;
    const pg = at?.page || this.viewCenter().page;
    const size = v.doc.fitSize(pg);
    let w = img.naturalWidth * 0.75, hh = img.naturalHeight * 0.75;
    if (ptW) { hh *= ptW / w; w = ptW; }
    const m = 28;
    const f = fill ? Math.min((size.w - 2 * m) / w, (size.h - 2 * m) / hh) : Math.min(1, (size.w * 0.6) / w, (size.h * 0.6) / hh, (v.el.clientHeight * 0.8) / (hh * v.scale), (v.el.clientWidth * 0.8) / (w * v.scale));
    w *= f; hh *= f;
    const { x, y } = at || (fill && !pg.grow ? { x: (size.w - w) / 2, y: m } : this.viewCenter(w, hh));
    const a = { id: uid(), type: 'image', asset, x, y, w, h: hh };
    v.doc.checkpoint();
    pg.annots.push(a);
    v.redrawPage(pg.id);
    this.setTool('select');
    v.setSelection(pg.id, [a.id]);
  }

  pasteImageFile(file, at) {
    const r = new FileReader();
    r.onload = () => this.insertImage(r.result, at);
    r.readAsDataURL(file);
  }

  /** Rechtsklick → Einfügen: wie Strg+V, nur liest Inkora die Zwischenablage selbst (Bild oder Text aus anderen Programmen) */
  async pasteFromMenu(at) {
    let items = [];
    try { items = await navigator.clipboard.read(); } catch {}
    const textItem = items.find((it) => it.types.includes('text/plain'));
    const text = textItem && (await (await textItem.getType('text/plain')).text());
    if (this.clipboard && (!this.clipTag || text === this.clipTag || !items.length)) return this.cmd('paste');
    for (const it of items) {
      const t = it.types.find((x) => x.startsWith('image/'));
      if (t) return this.pasteImageFile(await it.getType(t), at);
    }
    if (text && !text.startsWith('Inkora-Auswahl ')) {
      this.text.create(this.viewer, at.page.id, at.x, at.y);
      document.execCommand('insertText', false, text);
    } else toast('Die Zwischenablage enthält nichts zum Einfügen', true);
  }

  onPaste(e) {
    clearTimeout(this.pasteT);
    const v = this.viewer;
    if (!v || v.editing || e.target.closest?.('input,textarea,[contenteditable="true"]')) return;
    const text = e.clipboardData?.getData('text/plain');
    // eigene Auswahl zuletzt kopiert (oder Markierung ließ sich nicht schreiben)
    if (this.clipboard && (!this.clipTag || text === this.clipTag)) { e.preventDefault(); this.cmd('paste'); return; }
    const item = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith('image/'));
    if (item) { e.preventDefault(); this.pasteImageFile(item.getAsFile()); return; }
    if (text?.startsWith('Inkora-Auswahl ')) return;
    if (text) {
      e.preventDefault();
      const mid = this.viewCenter();
      const pg = mid.page;
      const lc = this.lastClick?.pageId === pg.id ? this.lastClick : mid;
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
      h('div.row', {}, colors, h('div.spacer'), h('span', {}, a.created ? new Date(a.created).toLocaleString(document.documentElement.lang || 'de') : ''),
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
      this.closeSplit();
      this.presentBack = { zoom: this.viewer.zoom, viewer: this.viewer };
      if (this.settings.presentTool !== 'keep') this.setTool(this.settings.presentTool || 'laser');
      this.buildPresentBar();
      this.viewer.setSolo(true);
      setTimeout(() => this.viewer?.fitPage(), 250); // nach dem Wechsel ins Vollbild
    } else {
      const { viewer, zoom } = this.presentBack || {};
      viewer?.setSolo(false);
      this.setTool(this.prePresentTool || 'pen');
      setTimeout(() => { if (viewer) { const cur = viewer.current; viewer.setZoom(zoom); viewer.scrollToPage(cur); } }, 250);
    }
  }

  /** Leiste der Präsentation laut Einstellungen → Präsentation */
  buildPresentBar() {
    document.getElementById('present-bar')?.remove();
    const s = this.settings;
    const tools = Object.fromEntries([...TOOLS, ...TOOLS2].map(([k, ic, title]) => [k, [ic, title]]));
    const make = {
      prev: () => iconBtn('ChevronLeft', 'Vorherige Seite', () => this.go(-1)),
      next: () => iconBtn('ChevronRight', 'Nächste Seite', () => this.go(1)),
      page: () => h('span.present-page'),
      undo: () => iconBtn('Undo2', 'Rückgängig', () => this.undo()),
      redo: () => iconBtn('Redo2', 'Wiederholen', () => this.redo()),
      ruler: () => iconBtn('PencilRuler', 'Lineal', () => this.toggleRuler()),
      colors: () => h('span.present-colors', {}, s.palette.slice(0, 8).map((c) => h('button.swatch', { style: { background: c }, title: c, onclick: () => { if (!this.toolOpts[this.tool]?.color) this.setTool('pen'); this.applyColor(c); } }))),
    };
    const bar = h('div#present-bar.' + (s.presentBarPos || 'bottom'), {},
      (s.presentTools || []).map((k) => make[k]?.() || (tools[k] && Object.assign(iconBtn(tools[k][0], tools[k][1], () => this.setTool(k)), { presentTool: k }))),
      iconBtn('Settings2', 'Leiste anpassen', () => openSettings(this, 'Präsentation')),
      iconBtn('X', 'Beenden (Esc)', () => this.present(false)));
    document.body.append(bar);
    this.markPresentTool();
    this.updateStatus();
  }
  markPresentTool() {
    for (const b of document.querySelectorAll('#present-bar > .icon-btn')) b.classList.toggle('active', !!b.presentTool && b.presentTool === this.tool);
  }
  go(d) {
    const v = this.viewer;
    if (!v) return;
    v.scrollToPage(clamp(v.current + d, 0, v.doc.pages.length - 1), this.presenting ? 'center' : 'start');
  }

  /* ================= Tastatur ================= */
  bindKeys() {
    document.addEventListener('keydown', (e) => this.handleKey(e));
    // Nie die Oberfläche selbst zoomen (Linux/WebKitGTK zoomt sonst wie ein Browser): Dokumente zoomt der Viewer selbst
    document.addEventListener('touchmove', (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
    document.addEventListener('wheel', (e) => { if (e.ctrlKey) e.preventDefault(); }, { passive: false });
    document.addEventListener('gesturestart', (e) => e.preventDefault());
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
    const act = this.hotkeys().get(keyCombo(e));
    const run = () => { e.preventDefault(); act.fn(); };

    if (ctrl || e.altKey) {
      const lk = k.toLowerCase();
      if (inField && !(ctrl && act?.inField)) return;
      if (act) return run();
      if (!ctrl) return;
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
      // Strg+V läuft über das paste-Event; kommt keins (macOS ohne Textfeld), wird die eigene Kopie eingefügt
      if (lk === 'v' && this.clipboard) this.pasteT = setTimeout(() => this.cmd('paste'), 150);
      return;
    }
    if (inField) return;

    if (k === 'Enter' && this.input.poly) { e.preventDefault(); this.input.finishPoly(); return; }
    if (k === 'Escape') {
      if (this.input.cancelPoly()) return;
      if (this.fullscreen && !this.presenting) return this.toggleFullscreen();
      if (this.presenting) return this.present(false);
      if (v?.selection.ids.size) return v.clearSelection();
      return this.setTool('select');
    }
    if (act && k.length > 1 && /^F\d/.test(k)) return run();
    if (!v) { if (act) run(); return; }
    if (k === 'Delete' || k === 'Backspace') { if (v.selection.ids.size) { e.preventDefault(); this.cmd('delete'); } return; }
    if (k.startsWith('Arrow') && v.selection.ids.size) {
      e.preventDefault();
      const s = e.shiftKey ? 10 : 1;
      this.nudge(k === 'ArrowLeft' ? -s : k === 'ArrowRight' ? s : 0, k === 'ArrowUp' ? -s : k === 'ArrowDown' ? s : 0);
      return;
    }
    if (this.presenting && (k === 'ArrowRight' || k === 'ArrowDown' || k === ' ')) { e.preventDefault(); this.go(1); return; }
    if (this.presenting && (k === 'ArrowLeft' || k === 'ArrowUp')) { e.preventDefault(); this.go(-1); return; }
    if (k === 'Home' && !e.repeat) { v.scrollToPage(0); return; }
    if (k === 'End' && !e.repeat) { v.scrollToPage(v.doc.pages.length - 1); return; }
    if (e.code === 'Space') {
      e.preventDefault();
      if (!this.input.spaceDown) { this.input.spaceDown = true; this.updateToolClasses(); }
      return;
    }
    // „Einfach lostippen“ nach Klick auf leere Stelle
    if (this.tool === 'select' && this.lastClick?.viewer === v && k.length === 1 && !e.altKey) {
      e.preventDefault();
      const lc = this.lastClick;
      this.lastClick = null;
      this.text.create(v, lc.pageId, lc.x, lc.y);
      document.execCommand('insertText', false, k);
      return;
    }
    if (act) run();
  }

  /** Alle belegbaren Befehle: [id, Name, Standardkürzel[], Funktion, auch im Textfeld?] */
  hotkeyActions() {
    const keyOf = Object.fromEntries(Object.entries(TOOL_KEYS).map(([k, t]) => [t, k.toUpperCase()]));
    return [
      ...[...TOOLS, ...TOOLS2].map(([k, , title]) => ['tool:' + k, title.split(/ [(–]/)[0], keyOf[k] ? [keyOf[k]] : [], () => this.setTool(k)]),
      ['ruler', 'Lineal ein/aus', ['U'], () => this.toggleRuler()],
      ['pagePrev', 'Vorherige Seite', ['ArrowLeft', 'PageUp'], () => this.go(-1)],
      ['pageNext', 'Nächste Seite', ['ArrowRight', 'PageDown'], () => this.go(1)],
      ['undo', 'Rückgängig', ['Strg+Z'], () => this.undo()],
      ['redo', 'Wiederholen', ['Strg+Y', 'Strg+Umschalt+Z'], () => this.redo()],
      ['duplicate', 'Auswahl duplizieren', ['Strg+D'], () => this.cmd('duplicate')],
      ['selectAll', 'Alles auf der Seite auswählen', ['Strg+A'], () => this.cmd('selectAll')],
      ['open', 'PDF öffnen', ['Strg+O'], () => this.openDialog(), true],
      ['new', 'Neues Notizbuch (Auswahl)', ['Strg+N'], () => F.newNotebookDialog(this)],
      ['newQuick', 'Neues Notizbuch (sofort)', ['Strg+T'], () => this.newNotebook()],
      ['save', 'Speichern', ['Strg+S'], () => this.save(), true],
      ['saveAs', 'Speichern unter', ['Strg+Umschalt+S'], () => this.save(this.doc, true), true],
      ['print', 'Drucken', ['Strg+P'], () => this.print(), true],
      ['close', 'Tab schließen', ['Strg+W'], () => this.doc && this.closeDoc(this.doc)],
      ['search', 'Suchen', ['Strg+F'], () => this.sidebar.focusSearch()],
      ['sidebar', 'Seitenleiste ein/aus', ['Strg+B'], () => this.sidebar.toggle()],
      ['bookmark', 'Lesezeichen für die Seite', ['Strg+Umschalt+B'], () => this.sidebar.addBookmark()],
      ['fitPage', 'Ganze Seite', ['Strg+0'], () => this.viewer?.fitPage()],
      ['fitWidth', 'Seitenbreite', ['Strg+1'], () => this.viewer?.fitWidth()],
      ['zoomIn', 'Vergrößern', ['Strg++', 'Strg+='], () => this.zoomBy(1.2)],
      ['zoomOut', 'Verkleinern', ['Strg+-'], () => this.zoomBy(1 / 1.2)],
      ['single', 'Ansicht: Eine Seite', ['Strg+2'], () => this.setLayout('single')],
      ['two', 'Ansicht: Zwei Seiten', ['Strg+3'], () => this.setLayout('two')],
      ['cover', 'Ansicht: Titelseite separat', ['Strg+4'], () => this.setLayout('cover')],
      ['split', 'Geteilte Ansicht', ['Strg+5'], () => this.toggleSplit()],
      ['guides', 'Hilfslinien', ['Strg+H'], () => this.toggleView('showGuides')],
      ['hideAnnots', 'Anmerkungen verstecken', ['Strg+Umschalt+H'], () => this.toggleView('hideAnnots')],
      ['present', 'Präsentation', ['F5'], () => this.present(!this.presenting)],
      ['fullscreen', 'Vollbild', ['F11'], () => this.toggleFullscreen()],
      ['settings', 'Einstellungen', [], () => openSettings(this, 'Allgemein')],
    ];
  }
  /** Kürzel eines Befehls: eigenes ('' = keins) oder Standard */
  keysOf([id, , def]) { const own = this.settings.hotkeys?.[id]; return own === undefined ? def : own ? [own] : []; }
  hotkeys() {
    const map = new Map();
    for (const a of this.hotkeyActions()) for (const key of this.keysOf(a)) map.set(key, { id: a[0], fn: a[3], inField: a[4] });
    return map;
  }

  bindDrop() {
    let hint = null;
    const ws = this.workspace;
    const isFiles = (e) => e.dataTransfer?.types.includes('Files');
    // Links und Text von außen neben ein Eingabefeld gezogen: nichts tun, sonst öffnet der Browser die Adresse anstelle von Inkora
    const block = (e) => { if (!e.dataTransfer?.types.includes('text/inkora-page') && !e.target.closest?.('input,textarea,[contenteditable="true"]')) { e.preventDefault(); if (e.type === 'dragover') e.dataTransfer.dropEffect = 'none'; } };
    document.addEventListener('dragover', (e) => {
      if (!isFiles(e)) return block(e);
      e.preventDefault();
      if (!hint) { hint = h('div.drop-hint', {}, 'PDF oder Bild hier ablegen'); ws.append(hint); }
    });
    document.addEventListener('dragleave', (e) => { if (!e.relatedTarget && hint) { hint.remove(); hint = null; } });
    document.addEventListener('drop', async (e) => {
      hint?.remove();
      hint = null;
      if (!isFiles(e)) return block(e);
      e.preventDefault();
      for (const f of e.dataTransfer.files) {
        if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) await this.openFile({ name: f.name, path: null, bytes: new Uint8Array(await f.arrayBuffer()) });
        else if (f.type.startsWith('image/')) {
          const v = this.viewer;
          const pv = v?.viewAt(e.clientX, e.clientY);
          const [x, y] = pv ? v.toPage(pv, e.clientX, e.clientY) : [];
          this.pasteImageFile(f, pv && { page: v.doc.pageById(pv.id), x, y });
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
    const end = this.pts[this.pts.length - 1];
    this.pts = this.pts.filter((p) => now - p.t < 450 || (this.held && p === end)); // gedrückt gehalten: Punkt bleibt stehen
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
