// Seitenleiste: Miniaturen, Gliederung, Anmerkungsliste, Suche.
import { h, icon, iconBtn, menu, modal, uid, debounce, escapeHtml } from './util.js';
import { addAttachment, saveAttachment } from './features.js';
import { renderFullPage } from './export.js';
import { thumbBox } from './endless.js';
import { pdfjs } from './doc.js';

const TYPE_NAMES = { ink: 'Freihand', line: 'Linie', rect: 'Rechteck', ellipse: 'Ellipse', text: 'Text', note: 'Notiz', stamp: 'Stempel', image: 'Bild', markup: 'Textmarkierung', label: 'Beschriftung' };

export class Sidebar {
  constructor(app) {
    this.app = app;
    this.el = document.getElementById('sidebar');
    this.tabsEl = document.getElementById('side-tabs');
    this.panelsEl = document.getElementById('side-panels');
    this.panels = {};
    this.active = 'pages';
    this.thumbCache = new Map(); // pageId -> {canvas, ver}
    this.dirtyThumbs = new Set();
    this.textCache = new WeakMap(); // doc -> Map(pdfIndex -> {str, items})
    const defs = [
      ['pages', 'LayoutGrid', 'Seiten'],
      ['outline', 'BookOpen', 'Gliederung'],
      ['bookmarks', 'Bookmark', 'Lesezeichen'],
      ['annots', 'MessageSquareText', 'Anmerkungen'],
      ['search', 'Search', 'Suchen (Strg+F)'],
      ['attach', 'Paperclip', 'Anhänge'],
    ];
    for (const [key, ic, title] of defs) {
      const b = iconBtn(ic, title, () => this.show(key), { small: true });
      b.dataset.key = key;
      this.tabsEl.append(b);
      const p = h('div.side-panel');
      this.panels[key] = p;
      this.panelsEl.append(p);
    }
    // Einklappen: bis auf diesen Knopf (Standard) oder ganz; Rechtsklick wählt die Art
    this.foldBtn = iconBtn('PanelLeftClose', 'Seitenleiste einklappen – Rechtsklick: Art wählen', () => this.fold(), { small: true });
    this.foldBtn.classList.add('side-fold');
    this.foldBtn.oncontextmenu = (e) => {
      e.preventDefault();
      const full = app.settings.sideFoldMode === 'full', set = (v) => { app.settings.sideFoldMode = v; app.saveSettings(); };
      menu(e.clientX, e.clientY, [
        { label: (full ? '' : '✓ ') + 'Einklappen, Knopf bleibt sichtbar', onclick: () => set('rail') },
        { label: (full ? '✓ ' : '') + 'Ganz schließen (wieder öffnen: Strg+B oder „Leiste“)', onclick: () => set('full') },
      ]);
    };
    this.tabsEl.append(this.foldBtn);
    this.io = new IntersectionObserver((ents) => {
      for (const e of ents) if (e.isIntersecting) this.renderThumb(e.target);
    }, { root: this.panelsEl, rootMargin: '300px 0px' });
    this.buildSearch();
    this.refreshThumbsSoon = debounce(() => this.refreshDirtyThumbs(), 500);
    this.refreshAnnotsSoon = debounce(() => { if (this.active === 'annots') this.renderAnnots(); }, 300);

    // Breite per Ziehen
    const rz = document.getElementById('side-resizer');
    rz.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      rz.setPointerCapture(e.pointerId);
      rz.classList.add('dragging');
      const x0 = e.clientX, w0 = this.el.offsetWidth;
      const dir = document.body.classList.contains('side-right') ? -1 : 1;
      rz.onpointermove = (ev) => { this.el.style.width = Math.max(160, Math.min(520, w0 + (ev.clientX - x0) * dir)) + 'px'; };
      rz.onpointerup = rz.onpointercancel = () => { rz.classList.remove('dragging'); rz.onpointermove = rz.onpointerup = rz.onpointercancel = null; this.app.settings.sideWidth = this.el.offsetWidth; this.app.saveSettings(); if (this.active === 'pages') this.renderPages(); };
    });
    if (app.settings.sideWidth) this.el.style.width = app.settings.sideWidth + 'px';
    if (app.settings.sideCollapsed) this.el.classList.add('collapsed');
    if (app.settings.sideRail) this.setRail(true);
    this.show('pages');
  }

  get doc() { return this.app.doc; }
  get viewer() { return this.app.viewer; }

  toggle(force) {
    const c = this.el.classList.toggle('collapsed', force === undefined ? undefined : !force);
    this.app.settings.sideCollapsed = c;
    if (!c && this.el.classList.contains('rail')) this.setRail(false); // Strg+B öffnet ganz
    this.app.saveSettings();
  }

  /** Knopf in der Leiste: einklappen bzw. wieder aufklappen */
  fold() {
    if (this.el.classList.contains('rail')) return this.setRail(false);
    if (this.app.settings.sideFoldMode === 'full') this.toggle(false); else this.setRail(true);
  }
  setRail(on) {
    this.el.classList.toggle('rail', on);
    this.foldBtn.replaceChildren(icon(on ? 'PanelLeftOpen' : 'PanelLeftClose'));
    this.foldBtn.title = on ? 'Seitenleiste aufklappen' : 'Seitenleiste einklappen – Rechtsklick: Art wählen';
    this.app.settings.sideRail = on;
    this.app.saveSettings();
  }

  show(key) {
    if (this.el.classList.contains('collapsed')) this.toggle(true);
    if (this.el.classList.contains('rail')) this.setRail(false);
    this.active = key;
    for (const b of this.tabsEl.children) b.classList.toggle('active', b.dataset.key === key);
    for (const [k, p] of Object.entries(this.panels)) p.classList.toggle('active', k === key);
    this.refresh();
    if (key === 'search') setTimeout(() => this.searchInput.focus(), 0);
  }

  refresh() {
    if (this.active === 'pages') this.renderPages();
    else if (this.active === 'outline') this.renderOutline();
    else if (this.active === 'annots') this.renderAnnots();
    else if (this.active === 'bookmarks') this.renderBookmarks();
    else if (this.active === 'attach') this.renderAttach();
  }

  /* ---------- Lesezeichen ---------- */
  addBookmark() {
    const doc = this.doc, v = this.viewer;
    if (!doc) return;
    const pg = doc.pages[v.current];
    doc.bookmarks.push({ id: uid(), title: `Seite ${v.current + 1}`, pageId: pg.id });
    doc.markDirty(true);
    this.show('bookmarks');
    this.renameBookmark(doc.bookmarks[doc.bookmarks.length - 1]);
  }

  async renameBookmark(b) {
    const inp = h('input.mini', { value: b.title, style: { width: '240px' } });
    setTimeout(() => inp.select(), 50);
    if (!(await modal('Lesezeichen', inp, [{ label: 'Abbrechen', value: false }, { label: 'OK', value: true, primary: true }], { enterValue: true }))) return;
    b.title = inp.value.trim() || b.title;
    this.doc.markDirty(true);
    this.renderBookmarks();
  }

  renderBookmarks() {
    const p = this.panels.bookmarks;
    p.innerHTML = '';
    const doc = this.doc;
    if (!doc) return;
    p.append(h('button.btn.full', { onclick: () => this.addBookmark() }, icon('BookmarkPlus'), ' Lesezeichen für diese Seite'));
    const list = doc.bookmarks.filter((b) => doc.pageIndex(b.pageId) >= 0);
    list.sort((a, b) => doc.pageIndex(a.pageId) - doc.pageIndex(b.pageId));
    if (!list.length) p.append(h('div.empty-hint', {}, 'Noch keine Lesezeichen. Strg+Umschalt+B setzt eines für die aktuelle Seite.'));
    for (const b of list) {
      const i = doc.pageIndex(b.pageId);
      p.append(h('div.list-item', {
        title: b.title,
        onclick: () => this.viewer.scrollToPage(i),
        ondblclick: () => this.renameBookmark(b),
        oncontextmenu: (e) => {
          e.preventDefault();
          menu(e.clientX, e.clientY, [
            { label: 'Umbenennen', icon: 'Pencil', onclick: () => this.renameBookmark(b) },
            { label: 'Löschen', icon: 'Trash2', onclick: () => { doc.bookmarks = doc.bookmarks.filter((x) => x !== b); doc.markDirty(true); this.renderBookmarks(); } },
          ]);
        },
      }, icon('Bookmark'), ' ', b.title, h('small', {}, `  S. ${i + 1}`)));
    }
  }

  /* ---------- Anhänge ---------- */
  renderAttach() {
    const p = this.panels.attach;
    p.innerHTML = '';
    const doc = this.doc;
    if (!doc) return;
    p.append(h('button.btn.full', { onclick: () => addAttachment(this.app) }, icon('Plus'), ' Datei anhängen…'));
    if (!doc.attachments.length) p.append(h('div.empty-hint', {}, 'Keine Anhänge. Angehängte Dateien werden in der PDF mitgespeichert.'));
    for (const at of doc.attachments) {
      const kb = Math.max(1, Math.round(at.data.length / 1024));
      p.append(h('div.list-item', {
        title: 'Doppelklick = speichern',
        ondblclick: () => saveAttachment(this.app, at),
        oncontextmenu: (e) => {
          e.preventDefault();
          menu(e.clientX, e.clientY, [
            { label: 'Speichern unter…', icon: 'Download', onclick: () => saveAttachment(this.app, at) },
            { label: 'Entfernen', icon: 'Trash2', onclick: () => { doc.attachments = doc.attachments.filter((x) => x !== at); doc.markDirty(true); this.renderAttach(); } },
          ]);
        },
      }, icon('Paperclip'), ' ', at.name, h('small', {}, `  ${kb} KB`)));
    }
  }

  /* ---------- Miniaturen ---------- */
  renderPages() {
    const p = this.panels.pages;
    this.io.disconnect();
    p.innerHTML = '';
    const doc = this.doc;
    if (!doc) return p.append(h('div.empty-hint', {}, 'Kein Dokument geöffnet'));
    const W = Math.max(80, this.el.clientWidth - 60);
    doc.pages.forEach((pg, i) => {
      const size = thumbBox(doc, pg);
      const tw = Math.round(Math.min(W, (W * 1.8 * size.w) / size.h)); // sehr hohe Seiten schmaler statt endlos lang
      const holder = h('div' + (size.more ? '.more' : ''), { style: { width: tw + 'px', margin: '0 auto', aspectRatio: size.w + ' / ' + size.h, background: '#fff', boxShadow: '0 1px 4px rgba(0,0,0,.2)' } });
      const cached = this.thumbCache.get(pg.id);
      if (cached && !this.dirtyThumbs.has(pg.id) && cached.w === tw) holder.append(cached.canvas);
      const t = h('div.thumb', {
        draggable: true,
        'data-id': pg.id,
        onclick: () => this.viewer.scrollToPage(i),
        oncontextmenu: (e) => { e.preventDefault(); this.thumbMenu(e, i); },
        ondragstart: (e) => { e.dataTransfer.setData('text/inkora-page', String(i)); e.dataTransfer.effectAllowed = 'move'; },
        ondragover: (e) => { if (e.dataTransfer.types.includes('text/inkora-page')) { e.preventDefault(); t.classList.add('drag-over'); } },
        ondragleave: () => t.classList.remove('drag-over'),
        ondrop: (e) => {
          t.classList.remove('drag-over');
          const from = +e.dataTransfer.getData('text/inkora-page');
          if (!isNaN(from)) { e.preventDefault(); this.app.pages.move(from, i); }
        },
      }, holder, h('span.num', {}, i + 1));
      t._w = tw;
      p.append(t);
      this.io.observe(t);
    });
    // Ende-Ziel zum Ablegen
    p.append(h('div', {
      style: { height: '40px' },
      ondragover: (e) => e.preventDefault(),
      ondrop: (e) => { const from = +e.dataTransfer.getData('text/inkora-page'); if (!isNaN(from)) this.app.pages.move(from, doc.pages.length); },
    }));
    this.markCurrent();
  }

  async renderThumb(t) {
    const doc = this.doc;
    const pg = doc?.pageById(t.dataset.id);
    if (!pg) return;
    const cached = this.thumbCache.get(pg.id);
    const holder = t.firstChild;
    if (cached && cached.w === t._w && !this.dirtyThumbs.has(pg.id)) {
      if (holder.firstChild !== cached.canvas) { holder.innerHTML = ''; holder.append(cached.canvas); }
      return;
    }
    if (t._rendering) return;
    t._rendering = true;
    this.dirtyThumbs.delete(pg.id);
    try {
      const size = thumbBox(doc, pg);
      // endlose Seite: Seitenverhältnis (und damit die Breite) ändert sich beim Schreiben
      if (pg.grow) { holder.classList.toggle('more', !!size.more); const W = Math.max(80, this.el.clientWidth - 60); t._w = Math.round(Math.min(W, (W * 1.8 * size.w) / size.h)); holder.style.width = t._w + 'px'; holder.style.aspectRatio = size.w + ' / ' + size.h; }
      const c = await renderFullPage(doc, pg, (t._w / size.w) * Math.min(2, devicePixelRatio || 1), size.clip);
      c.style.width = t._w + 'px';
      this.thumbCache.set(pg.id, { canvas: c, w: t._w });
      holder.innerHTML = '';
      holder.append(c);
    } catch (e) {
      console.warn(e);
    }
    t._rendering = false;
  }

  invalidateThumb(pageId) {
    this.dirtyThumbs.add(pageId);
    this.refreshThumbsSoon();
    this.refreshAnnotsSoon();
  }

  refreshDirtyThumbs() {
    if (this.active !== 'pages') return;
    for (const id of [...this.dirtyThumbs]) {
      const t = this.panels.pages.querySelector(`.thumb[data-id="${id}"]`);
      if (t) this.renderThumb(t);
    }
  }

  markCurrent() {
    const v = this.viewer;
    if (!v) return;
    const cur = this.doc.pages[v.current]?.id;
    let curEl = null;
    for (const t of this.panels.pages.children) {
      const on = t.dataset?.id === cur;
      t.classList?.toggle('current', on);
      if (on) curEl = t;
    }
    if (curEl && this.active === 'pages') {
      const pr = this.panelsEl.getBoundingClientRect(), r = curEl.getBoundingClientRect();
      if (r.top < pr.top || r.bottom > pr.bottom) curEl.scrollIntoView({ block: 'nearest' });
    }
  }

  thumbMenu(e, i) {
    const P = this.app.pages;
    menu(e.clientX, e.clientY, [
      { label: 'Nach rechts drehen', icon: 'RotateCw', onclick: () => P.rotate([i], 90) },
      { label: 'Nach links drehen', icon: 'RotateCcw', onclick: () => P.rotate([i], 270) },
      '-',
      { label: 'Leere Seite davor', icon: 'FilePlus', onclick: () => P.insertBlank(i) },
      { label: 'Leere Seite danach', icon: 'FilePlus2', onclick: () => P.insertBlank(i + 1) },
      { label: 'Duplizieren', icon: 'Files', onclick: () => P.duplicate(i) },
      { label: 'Seite kopieren', icon: 'Copy', onclick: () => P.copyPages([i]) },
      { label: 'Kopierte Seiten danach einfügen', icon: 'ClipboardPaste', disabled: !this.app.pageClipboard, onclick: () => P.pastePages(i + 1) },
      { label: 'PDF-Datei danach einfügen…', icon: 'FileInput', onclick: () => P.insertPdf(i + 1) },
      { label: 'Seite extrahieren…', icon: 'FileOutput', onclick: () => P.extract([i]) },
      { label: 'Muster ändern…', icon: 'Grid3x3', onclick: () => P.changePattern(i), disabled: this.doc.pages[i].kind !== 'blank' },
      '-',
      { label: 'Nach oben', icon: 'ArrowUp', onclick: () => P.move(i, i - 1), disabled: i === 0 },
      { label: 'Nach unten', icon: 'ArrowDown', onclick: () => P.move(i, i + 2), disabled: i === this.doc.pages.length - 1 },
      '-',
      { label: 'Anmerkungen der Seite löschen', icon: 'Eraser', onclick: () => P.clearAnnots(i) },
      { label: 'Seite löschen', icon: 'Trash2', onclick: () => P.remove([i]) },
    ]);
  }

  /* ---------- Gliederung ---------- */
  async renderOutline() {
    const p = this.panels.outline;
    p.innerHTML = '';
    const doc = this.doc;
    if (!doc) return;
    const outline = await doc.getOutline();
    if (!outline.length) return p.append(h('div.empty-hint', {}, 'Diese PDF hat kein Inhaltsverzeichnis.'));
    const build = (items) => h('div', {}, items.map((it) => {
      const kids = it.items?.length ? h('div.outline-children', {}, build(it.items)) : null;
      return h('div', {},
        h('div.list-item', {
          title: it.title,
          style: { fontWeight: it.bold ? 600 : '', fontStyle: it.italic ? 'italic' : '' },
          onclick: async () => {
            const idx = await doc.destToPageIndex(it.dest);
            if (idx >= 0) this.viewer.scrollToPage(idx);
          },
        }, it.title),
        kids);
    }));
    p.append(build(outline));
  }

  /* ---------- Anmerkungen ---------- */
  renderAnnots() {
    const p = this.panels.annots;
    p.innerHTML = '';
    const doc = this.doc;
    if (!doc) return;
    let count = 0;
    doc.pages.forEach((pg, i) => {
      if (!pg.annots.length) return;
      p.append(h('div.panel-title', {}, `Seite ${i + 1}`, h('small', { style: { color: 'var(--muted)', fontWeight: 400 } }, `(${pg.annots.length})`)));
      for (const a of pg.annots) {
        count++;
        const txt = a.type === 'text' ? stripHtml(a.html).slice(0, 80) : a.type === 'note' ? a.text?.slice(0, 80) : a.type === 'stamp' || a.type === 'label' || a.type === 'markup' ? a.text : '';
        const sw = h('span', { style: { display: 'inline-block', width: '10px', height: '10px', borderRadius: '50%', background: a.color || '#888', marginRight: '6px', verticalAlign: 'middle' } });
        p.append(h('div.list-item', {
          onclick: () => {
            const v = this.viewer;
            v.scrollToPage(i);
            v.setSelection(pg.id, [a.id]);
            this.app.setTool('select');
          },
        }, sw, TYPE_NAMES[a.type] || a.type, a.type === 'ink' && a.hl ? ' (Marker)' : '', txt ? h('small.notr', {}, ' – ' + txt) : null)); // Inhalt der Anmerkung nicht übersetzen
      }
    });
    if (!count) p.append(h('div.empty-hint', {}, 'Noch keine Anmerkungen.'));
  }

  /* ---------- Suche ---------- */
  buildSearch() {
    const p = this.panels.search;
    this.searchInput = h('input', { placeholder: 'Text suchen…', onkeydown: (e) => { if (e.key === 'Enter') this.search(); e.stopPropagation(); } });
    this.matchCase = h('input', { type: 'checkbox', title: 'Groß-/Kleinschreibung' });
    this.results = h('div');
    p.append(
      h('div.search-box', {}, this.searchInput, iconBtn('Search', 'Suchen', () => this.search(), { small: true })),
      h('label', { style: { display: 'flex', gap: '6px', alignItems: 'center', fontSize: '12px', color: 'var(--muted)', marginBottom: '8px' } }, this.matchCase, 'Groß-/Kleinschreibung beachten'),
      this.results,
    );
  }

  async pageText(doc, pg) {
    const index = (pg.src || 'main') + ':' + pg.index;
    let m = this.textCache.get(doc);
    if (!m) { m = new Map(); this.textCache.set(doc, m); }
    if (m.has(index)) return m.get(index);
    const page = await doc.pdfFor(pg).getPage(pg.index + 1);
    const tc = await page.getTextContent();
    let str = '';
    const items = [];
    for (const it of tc.items) {
      if (!('str' in it)) continue;
      items.push({ start: str.length, it });
      str += it.str + (it.hasEOL ? '\n' : ' ');
    }
    const r = { str, items };
    m.set(index, r);
    return r;
  }

  async search() {
    const q = this.searchInput.value.trim();
    const res = this.results;
    res.innerHTML = '';
    const doc = this.doc;
    if (!q || !doc) return;
    const token = (this.searchToken = {});
    const cs = this.matchCase.checked;
    const norm = (s) => (cs ? s : s.toLocaleLowerCase('de'));
    const nq = norm(q);
    const status = h('div.empty-hint', {}, 'Suche…');
    res.append(status);
    let total = 0;
    for (let i = 0; i < doc.pages.length; i++) {
      if (token !== this.searchToken || total > 500) break;
      const pg = doc.pages[i];
      const hits = [];
      if (pg.kind === 'pdf') {
        const { str, items } = await this.pageText(doc, pg);
        const ns = norm(str);
        let pos = ns.indexOf(nq);
        while (pos >= 0 && hits.length < 100) {
          const item = items.findLast((x) => x.start <= pos);
          hits.push({ snippet: str.slice(Math.max(0, pos - 30), pos + q.length + 40), at: pos - Math.max(0, pos - 30), item: item?.it });
          pos = ns.indexOf(nq, pos + nq.length);
        }
      }
      for (const a of pg.annots) {
        const t = a.type === 'text' ? stripHtml(a.html) : a.type === 'note' ? a.text || '' : a.type === 'stamp' ? a.text : '';
        const k = norm(t).indexOf(nq);
        if (k >= 0) hits.push({ snippet: t.slice(Math.max(0, k - 30), k + q.length + 40), at: k - Math.max(0, k - 30), annot: a });
      }
      for (const hit of hits) {
        total++;
        const sn = hit.snippet.replace(/\s+/g, ' ');
        const html = escapeHtml(sn.slice(0, hit.at)) + '<mark>' + escapeHtml(sn.slice(hit.at, hit.at + q.length)) + '</mark>' + escapeHtml(sn.slice(hit.at + q.length));
        res.append(h('div.list-item.search-result', {
          onclick: () => this.goToHit(i, pg, hit),
        }, h('small', {}, `S. ${i + 1}${hit.annot ? ' · Anmerkung' : ''}  `), h('span', { html: '…' + html + '…' })));
      }
    }
    if (token !== this.searchToken) return;
    status.textContent = total ? `${total} Treffer` : 'Keine Treffer';
    res.prepend(status);
  }

  async goToHit(i, pg, hit) {
    const v = this.viewer;
    if (hit.annot) {
      v.scrollToPage(i);
      v.setSelection(pg.id, [hit.annot.id]);
      return;
    }
    const page = await this.doc.pdfFor(pg).getPage(pg.index + 1);
    const vp = page.getViewport({ scale: 1 / page.userUnit, rotation: this.doc.totalRotation(pg) });
    const it = hit.item;
    if (!it) return v.scrollToPage(i);
    const tx = pdfjs.Util.transform(vp.transform, it.transform);
    const fh = Math.hypot(tx[2], tx[3]);
    const r = { x: tx[4], y: tx[5] - fh, w: Math.max(it.width, 20), h: fh * 1.2 };
    v.scrollToPoint(pg.id, r.x, r.y);
    setTimeout(() => v.flashRect(pg.id, r), 50);
  }

  focusSearch() {
    this.show('search');
    this.searchInput.select();
  }
}

function stripHtml(html) {
  const d = document.createElement('div');
  d.innerHTML = (html || '').replace(/<\/(div|p|li|tr|h1|h2)>/g, ' ');
  return d.textContent.replace(/\s+/g, ' ').trim();
}

export { icon };
