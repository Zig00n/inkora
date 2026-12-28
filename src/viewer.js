// Darstellung eines Dokuments: Seiten, Zoom, Lazy-Rendering, Anmerkungs-Ebenen.
import { h, clamp, iconBtn, isWebKitGTK, ratioLocked } from './util.js';
import { pdfjs } from './doc.js';
import { startCrop } from './crop.js';
import { contentBox } from './endless.js';
import { drawPattern, drawPageAnnots, bbox, unionBox, isHl, annotSvg, isVector, stacks, pinStacks, putOnTop, minWidth, transformAnnot, patternKey } from './draw.js';

/** SVG-Ebene nur dort ändern, wo sich etwas geändert hat: ein neuer Strich wird angehängt statt die ganze
 *  Ebene neu aufzubauen – sonst rastert die Grafikkarte bei hohem Zoom jedes Mal alle Striche neu */
function patchSvg(el, items) {
  // je Anmerkung ein <g>, zugeordnet über die ID: auch mehrere verstreute Änderungen (Radierer trifft alte und
  // neue Striche) bauen nur diese neu auf, nicht alles dazwischen (gemessen: 450 Striche je Bild)
  const want = new Map();
  for (let [k, x] of items) { while (want.has(k)) k += '~'; want.set(k, x); }
  const old = el._keys;
  if (!old) {
    el.innerHTML = [...want.values()].map((x) => '<g>' + x + '</g>').join('');
    let g = el.firstElementChild;
    el._keys = new Map([...want].map(([k, x]) => { const o = { el: g, html: x }; g = g.nextElementSibling; return [k, o]; }));
    return;
  }
  for (const [k, o] of old) if (want.get(k) !== o.html) o.el.remove();
  const keys = new Map();
  let prev = null;
  for (const [k, x] of want) {
    let o = old.get(k);
    if (o?.html !== x) {
      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      g.innerHTML = x;
      o = { el: g, html: x };
    }
    const at = prev ? prev.nextSibling : el.firstChild;
    if (at !== o.el) el.insertBefore(o.el, at);
    keys.set(k, o);
    prev = o.el;
  }
  el._keys = keys;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
const svgLayer = (cls) => { const s = document.createElementNS(SVG_NS, 'svg'); s.setAttribute('class', cls); s.setAttribute('preserveAspectRatio', 'none'); return s; };
import { textBoxStyle } from './rasterize.js';

export const CSS_UNIT = 96 / 72; // 100 % = echte Größe
const MAX_PIXELS = 16_000_000;
const BIG = 2.2e6; // pt² (größer als A2): Zeichenflächen decken nur den sichtbaren Teil ab, sonst würde alles unscharf

const pageCanvas = (q, s) => {
  const c = document.createElement('canvas');
  c.className = 'pdf-layer';
  c.width = Math.max(1, Math.round(q.w * s));
  c.height = Math.max(1, Math.round(q.h * s));
  return c;
};

export class Viewer {
  constructor(app, doc) {
    this.app = app;
    this.doc = doc;
    this.zoom = 1;
    this.views = new Map(); // pageId -> PageView
    this.current = 0;
    this.selection = { pageId: null, ids: new Set() };
    this.editing = null; // {pageId, annotId}
    this.el = h('div.viewer', { tabIndex: -1 });
    // Maus über der Bildlaufleiste → Leiste hervorheben (CSS .sb-hover)
    this.el.addEventListener('pointermove', (e) => {
      if (e.target !== this.el) { if (this.el.classList.contains('sb-hover')) this.el.classList.remove('sb-hover'); return; } // über den Seiten: nichts messen
      if (e.buttons) return;
      const r = this.el.getBoundingClientRect(), sv = this.el.offsetWidth - this.el.clientWidth, sh = this.el.offsetHeight - this.el.clientHeight;
      const left = getComputedStyle(this.el).direction === 'rtl'; // „Bildlaufleiste links“
      const on = (sv > 0 && (left ? e.clientX < r.left + sv : e.clientX > r.right - sv)) || (sh > 0 && e.clientY > r.bottom - sh);
      if (on !== this.el.classList.contains('sb-hover')) this.el.classList.toggle('sb-hover', on);
    });
    this.el.addEventListener('pointerleave', () => this.el.classList.remove('sb-hover'));
    this.pagesEl = h('div.pages');
    this.el.append(this.pagesEl);
    this.ro = new ResizeObserver(() => { for (const v of this.views.values()) { if (this.hasGrow) this.layoutView(v); this.makeRoom(v, true); this.coverView(v); } });
    this.ro.observe(this.el);
    this.io = new IntersectionObserver((ents) => this.onIntersect(ents), { root: this.el, rootMargin: '120% 0px' });
    this.visible = new Set();
    this.el.addEventListener('scroll', () => this.onScroll(), { passive: true });
    this.el.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });
    // macOS: Zwei-Finger-Zoom auf dem Trackpad
    this.el.addEventListener('gesturestart', (e) => { e.preventDefault(); this.gestureZoom = this.zoom; });
    this.el.addEventListener('gesturechange', (e) => { e.preventDefault(); if (this.gestureZoom) this.setZoom(this.gestureZoom * e.scale, { x: e.clientX, y: e.clientY }); });
    this.el.addEventListener('gestureend', (e) => { e.preventDefault(); this.gestureZoom = 0; });
    this.sync();
    this.applyView();
  }

  get scale() { return this.zoom * CSS_UNIT; }
  get dpr() { return window.devicePixelRatio || 1; }

  /* ---------- Seiten-DOM mit Modell abgleichen ---------- */
  /** Endlose Seite nach Rückgängig: der alte Stand kann kleiner sein als das, was man gerade sieht. Erst makeRoom kürzt, sonst ginge die Scrollposition verloren */
  keepSeen(v, p) {
    const base = String(p.base || '');
    if (p.grow && v.w && v.baseSize === base) {
      const x = Math.min(p.x || 0, v.x), y = Math.min(p.y || 0, v.y);
      Object.assign(p, { w: Math.max((p.x || 0) + p.w, v.x + v.w) - x, h: Math.max((p.y || 0) + p.h, v.y + v.h) - y, x, y });
    }
    v.baseSize = base;
  }
  sync() {
    const seen = new Set();
    this.hasGrow = this.doc.pages.some((p) => p.grow);
    this.doc.pages.forEach((p, i) => {
      seen.add(p.id);
      let v = this.views.get(p.id);
      if (!v) {
        v = this.createView(p.id);
        this.views.set(p.id, v);
        this.io.observe(v.el);
      }
      v.num.textContent = i + 1;
      if (this.pagesEl.children[i] !== v.el) this.pagesEl.insertBefore(v.el, this.pagesEl.children[i] || null);
      this.keepSeen(v, p);
      this.layoutView(v);
      this.makeRoom(v, true);
    });
    for (const [id, v] of this.views) {
      if (!seen.has(id)) {
        this.io.unobserve(v.el);
        v.el.remove();
        this.views.delete(id);
        this.visible.delete(id);
      }
    }
    if (this.selection.pageId && !seen.has(this.selection.pageId)) this.clearSelection();
    // Anmerkungen können sich geändert haben (Undo etc.)
    for (const v of this.views.values()) {
      if (v.pdfScale) {
        const p = this.doc.pageById(v.id);
        if (v.rotKey !== this.rotKey(p)) { v.pdfScale = 0; if (this.visible.has(v.id)) this.renderPage(v); }
        else this.drawAnnots(v);
      }
      this.renderObjects(v);
    }
    this.renderSelection();
    this.applySolo();
  }

  /** Präsentation: nur die aktuelle Seite zeigen */
  setSolo(on) {
    this.solo = on;
    this.el.classList.toggle('solo', on);
    this.applySolo();
  }
  applySolo() {
    const cur = this.solo && this.doc.pages[this.current]?.id;
    for (const v of this.views.values()) v.el.classList.toggle('off', this.solo && v.id !== cur);
  }

  rotKey(p) { return this.doc.totalRotation(p) + ':' + patternKey(p.pattern); }

  createView(id) {
    const el = h('div.page.loading', { 'data-id': id });
    const pdfC = h('canvas.pdf-layer');
    const base = this.createStack();
    const selL = h('div.sel-layer');
    const num = h('div.page-num');
    // Strich, der gerade entsteht: eigene Ebene, damit die fertigen Striche darunter nicht bei jedem Stiftpunkt neu gemalt werden
    const hlL = svgLayer('ann-svg hl-svg live-svg'), inkL = svgLayer('ann-svg ink-svg live-svg');
    hlL.innerHTML = inkL.innerHTML = '<g class="live"></g>';
    el.append(pdfC, base.hlC, base.hlS, hlL, base.inkC, base.objL, base.inkS, inkL, selL, num); // Reihenfolge wie layerOf
    return { id, el, pdfC, stacks: [base], hlL, inkL, selL, num, pdfScale: 0, annScale: 0, task: null, rotKey: null };
  }

  /** Ebenen eines Stapels (siehe stacks in draw.js): Freihand-Striche als Vektor (SVG) über den Zeichenflächen */
  createStack() {
    return { hlC: h('canvas.hl-layer'), hlS: svgLayer('ann-svg hl-svg'), inkC: h('canvas.ink-layer'), objL: h('div.obj-layer'), inkS: svgLayer('ann-svg ink-svg') };
  }

  /** Ebene el über den Ausschnitt q der Seite legen (ohne q: ganze Seite) */
  placeAt(v, el, q) {
    Object.assign(el.style, q ? { left: ((q.x - v.x) / v.w) * 100 + '%', top: ((q.y - v.y) / v.h) * 100 + '%', width: (q.w / v.w) * 100 + '%', height: (q.h / v.h) * 100 + '%' } : { left: '', top: '', width: '', height: '' });
  }

  /** So viele Ebenen-Sätze wie Stapel; was gerade gezeichnet wird, liegt im obersten */
  fitStacks(v, n) {
    if (v.stacks.length === n) return;
    while (v.stacks.length > n) for (const l of Object.values(v.stacks.pop())) if (l instanceof Element) l.remove();
    while (v.stacks.length < n) {
      const s = this.createStack();
      v.inkL.before(s.hlC, s.hlS, s.inkC, s.objL, s.inkS);
      v.stacks.push(s);
    }
    v.stacks[n - 1].hlS.after(v.hlL);
    this.placeObjects(v);
    this.placeLayers(v);
  }

  /** Text-Ebenen: Nullpunkt der Seite, Maßstab */
  placeObjects(v) {
    // WebKitGTK malt skalierte Ebenen nur in Ausgangsgröße und vergrößert dann das Bild (unscharfer Text): dort zoom, das neu setzt
    const s = this.scale, k = isWebKitGTK ? 1 : s, px = (n) => (n ? -n * k + 'px' : '');
    for (const { objL } of v.stacks) Object.assign(objL.style, { left: px(v.x), top: px(v.y), width: v.w + 'px', height: v.h + 'px', ...(isWebKitGTK ? { zoom: s } : { transform: `scale(${s})` }) });
  }

  /** Seiten-Layout, Hilfslinien, Anmerkungen ausblenden (aus den Einstellungen) */
  applyView() {
    const s = this.app.settings;
    this.el.classList.toggle('two-up', s.layout === 'two' || s.layout === 'cover');
    this.el.classList.toggle('cover', s.layout === 'cover');
    this.el.classList.toggle('guides', !!this.app.showGuides);
    this.el.classList.toggle('hide-annots', !!this.app.hideAnnots);
    this.updateGuides();
  }
  updateGuides() {
    const s = this.app.settings;
    this.el.style.setProperty('--guide', ((s.guideSpacing || 10) * 72 / 25.4) * this.scale + 'px');
    this.el.style.setProperty('--guide-color', (s.guideColor || '#4dabf7') + '66');
  }

  layoutView(v) {
    const p = this.doc.pageById(v.id);
    const { w, h: hh } = this.doc.pageSize(p), s = this.scale, x = p.x || 0, y = p.y || 0;
    // endlose Seite links/oben gewachsen (oder wieder kleiner): mitscrollen, damit der Inhalt auf dem Bildschirm stehen bleibt
    const dx = v.w ? (v.x - x) * s : 0, dy = v.w ? (v.y - y) * s : 0;
    const sl = dx && this.el.scrollLeft, st = dy && this.el.scrollTop; // vor der neuen Größe merken: wird die Seite kleiner, kürzt der Browser sonst zuerst
    v.x = x; v.y = y; v.w = w; v.h = hh;
    v.el.style.width = Math.round(w * s) + 'px';
    v.el.style.height = Math.round(hh * s) + 'px';
    v.el.classList.toggle('endless', !!p.grow);
    // Endlose Seiten beginnen links; was daneben schmaler ist als das Fenster, bleibt beim seitlichen Scrollen in der Mitte stehen
    const pin = this.hasGrow && Math.round(w * s) <= this.el.clientWidth;
    Object.assign(v.el.style, { position: pin ? 'sticky' : '', left: pin ? `calc(50% - ${Math.round(w * s) / 2}px)` : '', alignSelf: pin || p.grow ? 'flex-start' : '' });
    // Ebenen mit px-Lage: ihr Nullpunkt liegt auf dem Nullpunkt der Seite, nicht auf ihrer Ecke
    v.selL.style.left = x ? -x * s + 'px' : ''; v.selL.style.top = y ? -y * s + 'px' : '';
    v.el.style.setProperty('--guide-at', `${-x * s}px ${-y * s}px`);
    this.placeObjects(v);
    this.placeLayers(v);
    if (dx) this.el.scrollLeft = sl + dx;
    if (dy) this.el.scrollTop = st + dy;
  }

  /* ---------- Endlose und sehr große Seiten ---------- */
  /** Sichtbarer Teil einer Seite in pt (null: Ansicht verborgen oder Seite außerhalb) */
  seen(v) {
    const r = v.el.getBoundingClientRect(), R = this.el.getBoundingClientRect(), s = this.scale;
    const x = Math.max(0, (R.left - r.left) / s), y = Math.max(0, (R.top - r.top) / s);
    const w = Math.min(v.w, (R.right - r.left) / s) - x, h = Math.min(v.h, (R.bottom - r.top) / s) - y;
    return w > 0 && h > 0 ? { x: x + v.x, y: y + v.y, w, h } : null;
  }

  /** Endlose Seite wie in OneNote: Sie füllt immer das Fenster, rechts und unten bleibt hinter dem Inhalt gut eine
   *  Bildschirmgröße zum Weiterschreiben, links und oben ein schmaler Rand, der mitwächst. Das ist nur Ansicht, gespeichert
   *  wird bis zum Inhalt. shrink: Überflüssiges wieder abgeben, aber nie, was gerade zu sehen ist ('fit': auch das);
   *  extra: Ende des Textfelds, in dem gerade getippt wird */
  makeRoom(v, shrink = false, extra = null) {
    const p = this.doc.pageById(v.id);
    if (!p?.grow) return;
    const px = 1 / this.scale, cw = (this.el.clientWidth || 1000) * px, ch = (this.el.clientHeight || 800) * px;
    const none = { l: Infinity, t: Infinity, r: -Infinity, b: -Infinity }, c = contentBox(p) || none, s = shrink === true ? this.seen(v) : null;
    const X = p.x || 0, Y = p.y || 0, r = Math.max(c.r, extra?.r ?? c.r), b = Math.max(c.b, extra?.b ?? c.b);
    const low = (have, end, view) => {
      const aim = Math.min(0, Math.floor(end - Math.max(24, 32 * px)));
      return have > Math.min(0, end - 12 * px) ? aim : shrink && have < aim - 1 ? Math.max(have, Math.min(aim, view)) : have;
    };
    const high = (have, base, end, from, view, room) => {
      const fill = Math.max(base, from + room), aim = Math.max(fill, Math.ceil(end + 1.1 * room));
      return have < Math.max(fill, end + 0.8 * room) - 0.01 ? aim : shrink && have > aim + 1 ? Math.min(have, Math.max(aim, view)) : have;
    };
    const x = low(X, c.l, s ? s.x : 0), y = low(Y, c.t, s ? s.y : 0);
    const w = high(X + p.w, p.base[0], r, x, s ? s.x + s.w : 0, cw) - x, h = high(Y + p.h, p.base[1], b, y, s ? s.y + s.h : 0, ch) - y;
    if (x === X && y === Y && Math.abs(w - p.w) < 0.01 && Math.abs(h - p.h) < 0.01) return;
    Object.assign(p, { x, y, w, h });
    this.layoutView(v);
    this.coverView(v);
    // geteilte Ansicht: dieselbe Seite in der anderen Hälfte
    for (const o of this.app.allViewers?.() || []) if (o !== this && o.doc === this.doc) { const q = o.views.get(v.id); if (q) { o.layoutView(q); o.coverView(q); } }
  }

  windowed(v) {
    const p = this.doc.pageById(v.id);
    return !!p && (p.grow || (p.kind === 'blank' && v.w * v.h > BIG) || v.w * v.h * (this.scale * this.dpr) ** 2 > MAX_PIXELS);
  }

  /** Ausschnitt, den die Zeichenflächen und Strich-Ebenen abdecken: das Sichtbare und etwas drumherum */
  windowFor(v) {
    if (!this.windowed(v)) return null;
    const cw = this.el.clientWidth / this.scale || 900, ch = this.el.clientHeight / this.scale || 900;
    const s = this.seen(v) || { x: v.x, y: v.y, w: Math.min(v.w, cw), h: Math.min(v.h, ch) }; // noch außerhalb des Fensters: der Anfang der Seite
    const x = Math.max(v.x, s.x - 0.15 * cw), y = Math.max(v.y, s.y - 0.3 * ch);
    return { x, y, w: Math.min(v.x + v.w, s.x + s.w + 0.15 * cw) - x, h: Math.min(v.y + v.h, s.y + s.h + 0.3 * ch) - y };
  }
  /** Zeigt der Ausschnitt noch alles Sichtbare? Sonst neu zeichnen */
  coverView(v) {
    const q = v.win, s = v.pdfScale && q && this.seen(v);
    if (!s) return;
    const mx = 0.03 * s.w, my = 0.08 * s.h; // etwas früher, damit beim Scrollen kein leerer Streifen aufblitzt
    if (q && Math.max(v.x, s.x - mx) >= q.x - 0.01 && Math.max(v.y, s.y - my) >= q.y - 0.01 && Math.min(v.x + v.w, s.x + s.w + mx) <= q.x + q.w + 0.01 && Math.min(v.y + v.h, s.y + s.h + my) <= q.y + q.h + 0.01) return;
    this.renderPage(v);
  }
  placeLayers(v, pdfC = v.pdfC) {
    const a = this.area(v), svgs = [v.hlL, v.inkL, ...v.stacks.flatMap((s) => [s.hlS, s.inkS])];
    this.placeAt(v, pdfC, this.doc.pageById(v.id)?.kind === 'pdf' ? null : v.win);
    for (const c of svgs) this.placeAt(v, c, v.win);
    v.stacks.forEach((s, i) => { for (const c of [s.hlC, s.inkC]) this.placeAt(v, c, i ? s.box : v.win); });
    for (const s of svgs) s.setAttribute('viewBox', `${a.x} ${a.y} ${a.w} ${a.h}`);
  }
  /** Maße der Zeichenflächen in pt samt Lage auf der Seite */
  area(v) { return v.win || { x: v.x, y: v.y, w: v.w, h: v.h }; }

  /* ---------- Rendering ---------- */
  onIntersect(ents) {
    for (const e of ents) {
      const id = e.target.dataset.id;
      if (e.isIntersecting) {
        this.visible.add(id);
        const v = this.views.get(id);
        if (v && Math.abs(v.pdfScale - this.pxScale(v)) > 1e-6) this.renderPage(v);
        else if (v) this.coverView(v);
      } else {
        this.visible.delete(id);
      }
    }
    this.evict();
  }

  pxScale(v) {
    let s = this.scale * this.dpr;
    const { w, h } = this.area(v);
    if (w * h * s * s > MAX_PIXELS) s = Math.sqrt(MAX_PIXELS / (w * h));
    return s;
  }

  evict() {
    // Speicher sparen: ferne Seiten freigeben
    const rendered = [...this.views.values()].filter((v) => v.pdfScale && !this.visible.has(v.id));
    if (rendered.length < 12) return;
    for (const v of rendered) {
      v.task?.cancel();
      v.pdfC.width = v.pdfC.height = v.base = 0; v.job = null;
      this.dropDetail(v);
      for (const s of v.stacks) s.inkC.width = s.inkC.height = s.hlC.width = s.hlC.height = 0;
      v.pdfScale = 0;
      v.annScale = 0;
      v.el.classList.add('loading');
    }
  }

  async renderPage(v) {
    const p = this.doc.pageById(v.id);
    if (!p) return;
    const was = v.win;
    v.win = this.windowFor(v);
    const s = this.pxScale(v), q = this.area(v), full = { x: 0, y: 0, w: v.w, h: v.h };
    const coarse = v.win ? Math.min(s, Math.sqrt(MAX_PIXELS / 4 / (v.w * v.h))) : s;
    if (!v.pdfScale || v.rotKey !== this.rotKey(p)) v.base = 0;
    v.pdfScale = s;
    v.rotKey = this.rotKey(p);
    v.task?.cancel();
    v.task = null;
    const job = (v.job = {});
    const show = (canvas) => {
      this.placeLayers(v, canvas);
      v.pdfC.replaceWith(canvas);
      v.pdfC = canvas;
      v.el.classList.remove('loading');
      this.drawAnnots(v);
    };
    try {
      if (p.kind !== 'pdf') {
        const canvas = pageCanvas(q, s), ctx = canvas.getContext('2d');
        ctx.setTransform(s, 0, 0, s, -q.x * s, -q.y * s);
        drawPattern(ctx, p.pattern, v.w, v.h, { endless: p.grow, clip: v.win, gap: 4 / this.scale });
        show(canvas);
        return;
      }
      // Striche folgen beim Scrollen sofort, die Seite darunter ist grob schon da
      if (v.base && (was || v.win)) { this.placeLayers(v); this.drawAnnots(v); }
      if (!v.win || !v.base) {
        // stark vergrößert: die ganze Seite nur grob, das Scharfe kommt als Ausschnitt darüber
        const canvas = await this.paintPdf(v, p, full, coarse, job);
        if (!canvas) return;
        v.base = coarse;
        show(canvas);
      }
      if (!v.win) return this.dropDetail(v);
      const canvas = await this.paintPdf(v, p, q, s, job);
      if (!canvas) return;
      this.placeAt(v, canvas, q);
      this.dropDetail(v);
      v.pdfC.after((v.detail = canvas));
      // von einer kleinen Ansicht aus hineingezoomt: das Grobe darunter nachbessern, sonst scrollt man über Matsch
      if (v.base < 0.7 * coarse) { const c = await this.paintPdf(v, p, full, coarse, job); if (c) { v.pdfC.replaceWith(c); v.pdfC = c; v.base = coarse; } }
    } catch (e) {
      if (e?.name !== 'RenderingCancelledException') console.error(e);
    }
  }

  /** Ausschnitt q einer PDF-Seite im Maßstab s malen; null, wenn inzwischen etwas anderes gebraucht wird */
  async paintPdf(v, p, q, s, job) {
    const page = await this.doc.pdfFor(p).getPage(p.index + 1);
    if (v.job !== job) return null;
    const canvas = pageCanvas(q, s);
    const viewport = page.getViewport({ scale: s / page.userUnit, rotation: this.doc.totalRotation(p) });
    const params = { canvas, viewport, annotationMode: pdfjs.AnnotationMode.ENABLE };
    if (q.x || q.y) params.transform = [1, 0, 0, 1, -q.x * s, -q.y * s];
    if (this.doc.ocFor(p)) params.optionalContentConfigPromise = Promise.resolve(this.doc.ocFor(p));
    v.task = page.render(params);
    await v.task.promise;
    if (v.job !== job) return null;
    v.task = null;
    return canvas;
  }
  dropDetail(v) { v.detail?.remove(); v.detail = null; }

  /** Seite samt Gästen: Teile von Elementen, die beim Ziehen gerade von einer Nachbarseite herüberragen (nur Anzeige) */
  pageWithGuests(v) {
    const p = this.doc.pageById(v.id);
    return p && v.guests ? { ...p, annots: putOnTop(p.annots, v.guests) } : p;
  }

  /** Zeichnet Strich-/Form-Ebenen neu. extra = Vorschau-Anmerkung, skip = ausgeblendete IDs */
  drawAnnots(v, extra = null, skip = null, live = null) {
    const p = this.pageWithGuests(v);
    if (!p) return;
    v.annScale = this.pxScale(v);
    const all = stacks(p.annots);
    this.fitStacks(v, all.length);
    all.forEach((annots, i) => (i === all.length - 1 ? this.drawStack(v, i, annots, extra, skip, live) : this.drawStack(v, i, annots, null, skip)));
  }

  /** Einen Stapel zeichnen. extra (entsteht gerade) und live (wird gerade radiert) bekommt nur der oberste */
  drawStack(v, i, annots, extra, skip, live) {
    const L = v.stacks[i], s = v.annScale, q = this.area(v);
    // Freihand → SVG-Vektoren, alles andere → Zeichenfläche
    let vec = annots.filter((a) => isVector(a) && !skip?.has(a.id));
    const flats = annots.filter((a) => !isVector(a) && a.type !== 'text' && a.type !== 'note' && !skip?.has(a.id));
    if (extra && !isVector(extra)) flats.push(extra);
    if (v.win) { // nur Striche im Ausschnitt: Tausende außerhalb ließen das Scrollen sonst ruckeln
      const m = 20, x0 = q.x - m, y0 = q.y - m, x1 = q.x + q.w + m, y1 = q.y + q.h + m;
      vec = vec.filter((a) => { const b = bbox(a); return b.x < x1 && b.x + b.w > x0 && b.y < y1 && b.y + b.h > y0; });
    }
    // Zeichenflächen nur anfassen, wenn etwas darauf ist oder war: jedes Leeren lädt sie neu zur Grafik hoch,
    // bei 800 % zwei Flächen à 16 Mio. Pixel – in jedem Radier-Bild
    // Weitere Stapel bekommen nur so viel Fläche wie nötig, sonst kostete bei hohem Zoom jeder noch einmal 128 MB
    const r = i ? this.flatBox(flats, q) : q;
    const W = r ? Math.max(1, Math.round(r.w * s)) : 0, H = r ? Math.max(1, Math.round(r.h * s)) : 0;
    for (const c of [L.inkC, L.hlC]) if (c.width !== W || c.height !== H) { c.width = W; c.height = H; L.flatUsed = false; }
    if (i) { L.box = r; for (const c of [L.inkC, L.hlC]) this.placeAt(v, c, r); }
    if (r && (flats.length || L.flatUsed)) {
      const ink = L.inkC.getContext('2d'), hl = L.hlC.getContext('2d');
      for (const c of [ink, hl]) { c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, W, H); c.setTransform(s, 0, 0, s, -r.x * s, -r.y * s); }
      drawPageAnnots(ink, hl, { annots: flats }, this.doc, { onAsync: () => this.drawAnnots(v) });
    }
    L.flatUsed = !!flats.length;
    if (extra && isVector(extra)) vec.push(extra);
    // live = Striche, die gerade bearbeitet werden (Radierer): auf die eigene Ebene, damit die große Strichebene
    // nicht in jedem Bild neu gerastert wird
    const hlA = [], inkA = [], hlLive = [], inkLive = [], min = minWidth(this.scale);
    for (const a of vec) (live?.has(a.id) ? (isHl(a) ? hlLive : inkLive) : (isHl(a) ? hlA : inkA)).push([a.id, annotSvg(a, min)]);
    patchSvg(L.hlS, hlA);
    patchSvg(L.inkS, inkA);
    if (i < v.stacks.length - 1) return;
    for (const [el, items] of [[v.hlL, hlLive], [v.inkL, inkLive]]) {
      const g = el.firstChild;
      if (items.length) patchSvg(g, items);
      else if (g._keys || g.firstChild) { g.innerHTML = ''; g._keys = null; }
    }
  }

  /** Sichtbarer Teil der Fläche, die Bilder, Stempel … einnehmen */
  flatBox(flats, q) {
    if (!flats.length) return null;
    const b = unionBox(flats.map(bbox)), m = 12;
    const x = Math.max(q.x, b.x - m), y = Math.max(q.y, b.y - m), w = Math.min(q.x + q.w, b.x + b.w + m) - x, hh = Math.min(q.y + q.h, b.y + b.h + m) - y;
    return w > 0 && hh > 0 ? { x, y, w, h: hh } : null;
  }

  /* Über eine Seitengrenze geteilte Elemente: jede Seite hat ein eigenes, vollständiges Element und zeigt davon nur ihren Teil.
     split = { self, with: IDs der Gegenstücke, ox/oy: Lage der Seite im gemeinsamen Raum }. self ≠ id heißt: Kopie, nicht verbunden. */
  splitParts(a) {
    const linked = (b, id) => b.split?.self === b.id && b.split.with.includes(id);
    if (a.split?.self !== a.id) return [];
    return this.doc.pages.flatMap((page) => page.annots.filter((b) => b !== a && linked(a, b.id) && linked(b, a.id)).map((b) => ({ page, b })));
  }
  /** Änderungen an geteilten Elementen dieser Seite auf die Gegenstücke übertragen */
  syncSplit(pageId) {
    for (const a of this.doc.pageById(pageId)?.annots || []) {
      for (const { page, b } of this.splitParts(a)) {
        const c = { ...structuredClone(a), id: b.id, split: b.split, z: b.z };
        transformAnnot(c, { x: 0, y: 0, w: 1, h: 1 }, { x: a.split.ox - b.split.ox, y: a.split.oy - b.split.oy, w: 1, h: 1 });
        page.annots = page.annots.map((q) => (q === b ? c : q));
        this.partChanged(page.id);
      }
    }
  }
  /** Gegenstücke der (gelöschten oder gerade verschobenen) Elemente entfernen */
  dropParts(annots) {
    for (const a of annots) for (const { page, b } of this.splitParts(a)) {
      page.annots = page.annots.filter((q) => q !== b);
      this.partChanged(page.id);
    }
  }
  partChanged(pageId) {
    this.refreshPage(pageId);
    this.app.onPageChanged?.(this.doc, pageId, this);
  }

  redrawPage(pageId) {
    pinStacks(this.doc.pageById(pageId)?.annots || []);
    this.syncSplit(pageId);
    const v = this.views.get(pageId);
    if (!v) return;
    this.makeRoom(v);
    if (v.pdfScale) this.drawAnnots(v);
    this.renderObjects(v);
    this.renderSelection();
    this.app.onPageChanged?.(this.doc, pageId, this);
  }
  /** Seite wurde in der anderen Hälfte (geteilte Ansicht) geändert */
  refreshPage(pageId) {
    const v = this.views.get(pageId);
    if (!v) return;
    if (v.pdfScale) this.drawAnnots(v);
    this.renderObjects(v);
    this.renderSelection();
  }

  /** Textfelder & Notizen als DOM */
  renderObjects(v) {
    const p = this.pageWithGuests(v);
    if (!p) return;
    const all = stacks(p.annots), keep = new Set(), have = new Map();
    this.fitStacks(v, all.length);
    for (const s of v.stacks) for (const el of s.objL.children) have.set(el.dataset.aid, el);
    const last = new Map(); // je Stapel das zuletzt einsortierte Element
    for (const [a, L] of all.flatMap((g, i) => g.map((a) => [a, v.stacks[i].objL]))) {
      if (a.type !== 'text' && a.type !== 'note') continue;
      keep.add(a.id);
      let el = have.get(a.id);
      const isEditing = this.editing?.annotId === a.id;
      if (!el) el = a.type === 'text' ? h('div.tb', { 'data-aid': a.id }) : h('div.note-icon', { 'data-aid': a.id }, '≡');
      const at = last.has(L) ? last.get(L).nextSibling : L.firstChild;
      if (at !== el && !(isEditing && el.parentNode)) L.insertBefore(el, at); // beim Bearbeiten nicht umhängen, das nähme den Fokus
      last.set(L, el.parentNode === L ? el : last.get(L) || el);
      if (a.type === 'text') {
        if (!isEditing) {
          if (el.innerHTML !== a.html) el.innerHTML = a.html;
          el.removeAttribute('style');
          Object.assign(el.style, textBoxStyle(a));
        }
      } else {
        el.style.left = a.x + 'px';
        el.style.top = a.y + 'px';
        el.style.backgroundColor = a.color || '#ffd43b';
      }
    }
    for (const [id, el] of have) if (!keep.has(id)) el.remove();
  }

  objElement(pageId, annotId) {
    return this.views.get(pageId)?.el.querySelector(`.obj-layer > [data-aid="${annotId}"]`);
  }

  /* ---------- Auswahl ---------- */
  setSelection(pageId, ids) {
    const old = this.selection.pageId;
    this.selection = { pageId, ids: new Set(ids) };
    if (old && old !== pageId) this.renderSelection(old);
    this.renderSelection();
    this.app.onSelectionChanged?.();
  }
  clearSelection() {
    if (!this.selection.ids.size) return;
    const old = this.selection.pageId;
    this.selection = { pageId: null, ids: new Set() };
    this.renderSelection(old);
    this.app.onSelectionChanged?.();
  }
  selectedAnnots() {
    const p = this.selection.pageId && this.doc.pageById(this.selection.pageId);
    if (!p) return [];
    return p.annots.filter((a) => this.selection.ids.has(a.id));
  }
  selectionBox() {
    const sel = this.selectedAnnots();
    return sel.length ? unionBox(sel.map(bbox)) : null;
  }

  renderSelection(pageId = this.selection.pageId) {
    const v = pageId && this.views.get(pageId);
    if (!v) return;
    v.selL.innerHTML = '';
    if (pageId !== this.selection.pageId) return;
    const sel = this.selectedAnnots();
    if (!sel.length) return;
    const s = this.scale;
    for (const a of sel) {
      if (sel.length > 1) {
        const b = bbox(a);
        v.selL.append(h('div.sel-box', { style: { left: b.x * s + 'px', top: b.y * s + 'px', width: b.w * s + 'px', height: b.h * s + 'px', opacity: 0.45 } }));
      }
    }
    const u = unionBox(sel.map(bbox));
    v.selL.append(h('div.sel-box', { style: { left: u.x * s - 3 + 'px', top: u.y * s - 3 + 'px', width: u.w * s + 6 + 'px', height: u.h * s + 6 + 'px' } }));
    const canResize = !(sel.length === 1 && sel[0].type === 'note');
    if (canResize) {
      for (const [hx, hy] of handlePositions(u)) {
        v.selL.append(h('div.sel-handle', { style: { left: hx * s + 'px', top: hy * s + 'px' } }));
      }
    }
    if (!this.app.input?.drag) this.selectionMenu(v, u, s);
  }

  /** Kleines Menü an der Auswahl: kopieren, duplizieren, Ebene, löschen */
  selectionMenu(v, u, s) {
    const B = (ic, t, cmd) => iconBtn(ic, t, () => { this.app.focusViewer(this); this.app.cmd(cmd); }, { small: true });
    // Seitenverhältnis sperren: je Element, sonst gilt der Standard aus den Einstellungen (Umschalt beim Ziehen kehrt es kurz um)
    const sel = this.selectedAnnots(), locked = ratioLocked(sel, this.app.settings);
    const lock = iconBtn(locked ? 'Lock' : 'LockOpen', locked ? 'Seitenverhältnis gesperrt – klicken zum Entsperren' : 'Seitenverhältnis sperren (beim Ziehen an den Ecken nicht verzerren)', () => {
      this.doc.checkpoint();
      for (const a of sel) a.lockRatio = !locked;
      this.doc.markDirty();
      this.renderSelection();
    }, { small: true });
    lock.classList.toggle('active', locked);
    const m = h('div.sel-menu', { onpointerdown: (e) => e.stopPropagation(), ondblclick: (e) => e.stopPropagation() },
      B('Copy', 'Kopieren (Strg+C)', 'copy'), B('CopyPlus', 'Duplizieren (Strg+D)', 'duplicate'), lock,
      ...(sel.length === 1 && sel[0].type === 'image' ? [iconBtn('Crop', 'Bild zuschneiden', () => { this.app.focusViewer(this); startCrop(this, v.id, sel[0]); }, { small: true })] : []),
      B('BringToFront', 'In den Vordergrund', 'front'), B('SendToBack', 'In den Hintergrund', 'back'), B('Trash2', 'Löschen (Entf)', 'delete'));
    v.selL.append(m);
    // über der Auswahl, sonst darunter; nie außerhalb der Seite oder des Fensters
    const q = this.seen(v) || v, X = q.x * s, Y = q.y * s, W = X + q.w * s, H = Y + q.h * s, mw = m.offsetWidth, mh = m.offsetHeight;
    let top = u.y * s - mh - 14;
    if (top < Y + 2) top = (u.y + u.h) * s + 14;
    if (top + mh > H - 2) top = Math.max(Y + 2, u.y * s + 8);
    m.style.left = clamp((u.x + u.w / 2) * s - mw / 2, X + 2, Math.max(X + 2, W - mw - 2)) + 'px';
    m.style.top = top + 'px';
  }

  /* ---------- Zoom & Scroll ---------- */
  /** 10 %, bei riesigen Seiten weniger: so weit, dass die ganze Seite ins Fenster passt */
  minZoom() {
    const pd = this.pad(), W = this.el.clientWidth - 2 * this.gap() - 4, H = this.el.clientHeight - pd.top - pd.bottom;
    let z = 0.1;
    for (const p of this.doc.pages) { const { w, h } = this.doc.fitSize(p); z = Math.min(z, W / (w * CSS_UNIT), H / (h * CSS_UNIT)); }
    return Math.max(z, 0.001);
  }

  setZoom(z, anchor) {
    z = clamp(z, z < 0.1 ? this.minZoom() : 0.1, 8);
    if (Math.abs(z - this.zoom) < 1e-4) return;
    const rect = this.el.getBoundingClientRect();
    const ax = anchor ? anchor.x - rect.left : rect.width / 2;
    const ay = anchor ? anchor.y - rect.top : rect.height / 2;
    // Punkt unter dem Anker merken (Seite + Position in pt)
    let ref = null;
    for (const v of this.views.values()) {
      const r = v.el.getBoundingClientRect();
      if (rect.top + ay >= r.top - 10 && rect.top + ay <= r.bottom + 10) {
        ref = { v, px: (rect.left + ax - r.left) / this.scale + v.x, py: (rect.top + ay - r.top) / this.scale + v.y };
        break;
      }
    }
    this.zoom = z;
    for (const v of this.views.values()) {
      this.layoutView(v);
      this.makeRoom(v); // auch weit herausgezoomt füllt eine endlose Seite das Fenster
      // Bestehende Canvas werden per CSS skaliert, bis neu gerendert ist
    }
    if (ref) {
      const r = ref.v.el.getBoundingClientRect();
      this.el.scrollLeft += r.left + (ref.px - ref.v.x) * this.scale - (rect.left + ax);
      this.el.scrollTop += r.top + (ref.py - ref.v.y) * this.scale - (rect.top + ay);
    }
    this.renderSelection();
    this.updateGuides();
    clearTimeout(this.zoomT);
    this.zoomT = setTimeout(() => {
      for (const id of this.visible) {
        const v = this.views.get(id);
        if (v) { this.makeRoom(v, true); this.renderPage(v); }
      }
      this.evict();
    }, 140);
    this.app.onZoomChanged?.(this);
  }

  /** open: gerade geöffnet – eine breit beschriebene endlose Seite dann lesbar groß statt ganz im Bild */
  fitWidth(open = false) {
    const two = this.el.classList.contains('two-up') && this.doc.pages.length > 1;
    const maxW = Math.max(...this.doc.pages.map((p) => (open && p.grow ? p.base[0] : this.doc.fitSize(p).w))) * (two ? 2 : 1);
    const avail = this.el.clientWidth - (two ? 3 : 2) * this.gap() - 4;
    this.setZoom(avail / (maxW * CSS_UNIT));
    this.toLeftEdge();
  }
  /** Endlose Seite ist breiter als das Fenster: an ihren linken Rand, dort beginnt der Inhalt */
  toLeftEdge() {
    const p = this.doc.pages[this.current], v = p?.grow && this.views.get(p.id);
    if (!v) return;
    this.makeRoom(v, 'fit');
    this.el.scrollLeft += v.el.getBoundingClientRect().left - this.el.getBoundingClientRect().left - (this.el.classList.contains('two-up') ? this.gap() : 0);
  }
  fitPage() {
    const p = this.doc.pages[this.current] || this.doc.pages[0];
    const { w, h: hh } = this.doc.fitSize(p);
    const zw = (this.el.clientWidth - 2 * this.gap() - 4) / (w * CSS_UNIT);
    const pd = this.pad();
    const zh = (this.el.clientHeight - pd.top - pd.bottom) / (hh * CSS_UNIT);
    this.setZoom(p.grow && this.solo ? zw : Math.min(zw, zh)); // Präsentation: lange endlose Seite lesbar statt als schmaler Streifen
    this.scrollToPage(this.current, 'start');
    this.toLeftEdge();
  }
  gap() {
    return this.solo ? 0 : parseFloat(getComputedStyle(this.el).getPropertyValue('--page-gap')) || 18;
  }

  /** Abstand oben/unten in px (Seitenabstand + beim Glas-Effekt die Leisten, die über der Ansicht liegen) */
  pad() {
    const cs = getComputedStyle(this.el);
    return { top: parseFloat(cs.paddingTop) || 0, bottom: parseFloat(cs.paddingBottom) || 0 };
  }

  onWheel(e) {
    // Präsentation: Mausrad blättert, solange nichts zu scrollen ist
    if (this.solo && !e.ctrlKey && !e.metaKey && this.el.scrollHeight <= this.el.clientHeight + 2) {
      e.preventDefault();
      if (Math.abs(e.deltaY) > 8 && e.timeStamp - (this.wheelT || 0) > 350) { this.wheelT = e.timeStamp; this.app.go(Math.sign(e.deltaY)); }
      return;
    }
    if (e.altKey && !e.ctrlKey) { e.preventDefault(); this.el.scrollLeft += e.deltaY || e.deltaX; return; } // Alt + Mausrad = seitlich
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      // Touchpad: Zwei-Finger-Zoom kommt als Strg+Rad mit kleinen, krummen Werten – Faktor wie die Finger (e^(−Δ/100))
      const pad = !Number.isInteger(e.deltaY) && Math.abs(e.deltaY) < 50;
      const f = Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : pad ? 0.01 : 0.0018));
      this.setZoom(this.zoom * f, { x: e.clientX, y: e.clientY });
    }
  }

  onScroll() {
    if (this.scrollRaf) return;
    this.scrollRaf = requestAnimationFrame(() => {
      this.scrollRaf = 0;
      for (const id of this.visible) { const v = this.views.get(id); if (v) this.coverView(v); }
      if (this.solo) return;
      const r = this.el.getBoundingClientRect();
      const mid = r.top + r.height * 0.4;
      let idx = this.current;
      for (let i = 0; i < this.doc.pages.length; i++) {
        const v = this.views.get(this.doc.pages[i].id);
        const pr = v.el.getBoundingClientRect();
        if (pr.bottom >= mid) { idx = i; break; }
      }
      if (idx !== this.current) {
        this.current = idx;
        this.app.onCurrentPageChanged?.(this);
      }
    });
  }

  scrollToPage(i, block = 'start', smooth = false) {
    const p = this.doc.pages[clamp(i, 0, this.doc.pages.length - 1)];
    const v = p && this.views.get(p.id);
    if (!v) return;
    if (this.solo) {
      this.current = this.doc.pageIndex(p.id);
      this.applySolo();
      this.el.scrollTo({ top: 0, left: 0 });
      if (Math.abs(v.pdfScale - this.pxScale(v)) > 1e-6) this.renderPage(v);
      this.app.onCurrentPageChanged?.(this);
      return;
    }
    const top = v.el.offsetTop - this.pad().top + (block === 'center' ? -(this.el.clientHeight - v.el.offsetHeight) / 2 : 0);
    this.el.scrollTo({ top, behavior: smooth ? 'smooth' : 'auto' });
    this.current = this.doc.pageIndex(p.id);
    const r = v.el.getBoundingClientRect(), R = this.el.getBoundingClientRect();
    if (p.grow && (r.right <= R.left || r.left >= R.right)) this.toLeftEdge(); // von einer breiteren Seite kommend: lag seitlich außerhalb
    this.app.onCurrentPageChanged?.(this);
  }

  /** Bringt eine Stelle (pt) einer Seite in Sicht */
  scrollToPoint(pageId, x, y) {
    const v = this.views.get(pageId);
    if (!v) return;
    this.el.scrollTo({ top: v.el.offsetTop + (y - v.y) * this.scale - this.el.clientHeight / 3, left: v.el.offsetLeft + (x - v.x) * this.scale - this.el.clientWidth / 2 });
  }

  flashRect(pageId, r) {
    const v = this.views.get(pageId);
    if (!v) return;
    const s = this.scale;
    const f = h('div.search-flash', { style: { left: r.x * s + 'px', top: r.y * s + 'px', width: r.w * s + 'px', height: r.h * s + 'px' } });
    v.selL.append(f);
    setTimeout(() => f.remove(), 2500);
  }

  /** Bildschirmposition → Seitenkoordinaten */
  toPage(v, clientX, clientY) {
    const r = v.el.getBoundingClientRect();
    return [(clientX - r.left) / this.scale + v.x, (clientY - r.top) / this.scale + v.y];
  }
  viewAt(clientX, clientY) {
    const el = document.elementFromPoint(clientX, clientY)?.closest('.page');
    return el && this.views.get(el.dataset.id);
  }

  /** hard: auch die Zeichenflächen neu anlegen (macOS verwirft deren Inhalt im Ruhezustand) */
  rerenderAll(hard = false) {
    if (hard) {
      const { scrollTop, scrollLeft } = this.el;
      this.pagesEl.style.display = 'none';
      void this.el.offsetHeight; // Ebenen neu aufbauen lassen
      this.pagesEl.style.display = '';
      Object.assign(this.el, { scrollTop, scrollLeft });
    }
    for (const v of this.views.values()) {
      if (hard) for (const s of v.stacks) s.inkC.width = s.hlC.width = 0;
      v.pdfScale = 0;
      this.layoutView(v);
      if (this.visible.has(v.id)) this.renderPage(v);
    }
  }

  destroy() {
    this.ro.disconnect();
    this.io.disconnect();
    for (const v of this.views.values()) v.task?.cancel();
    this.el.remove();
  }
}

export function handlePositions(u) {
  const { x, y, w, h: hh } = u;
  return [
    [x, y], [x + w / 2, y], [x + w, y],
    [x, y + hh / 2], [x + w, y + hh / 2],
    [x, y + hh], [x + w / 2, y + hh], [x + w, y + hh],
  ];
}
