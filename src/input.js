// Zeiger-Eingabe für alle Werkzeuge.
import { uid, menu, toast, ratioLocked } from './util.js';
import { t as tr } from './i18n.js';
import * as platform from './platform.js';
import { selectText, snapStroke, isScribble } from './textsel.js';
import { renderFullPage } from './export.js';
import { hitTest, bbox, unionBox, seenAt, putOnTop, transformAnnot, eraseInkPart, cleanCuts, chunkPoints, simplify, boxIntersects, measureStamp, inkSvg, widen, minWidth, pointInPoly } from './draw.js';
import { inkToShape } from './schreibhilfen.js';
import { fillAt } from './fill.js';

/** Stempeltext beim Einfügen: Standard-Stempel in der App-Sprache, {datum}/{zeit} im passenden Format */
export const stampText = (x) => tr(x).replace(/\{datum\}/gi, new Date().toLocaleDateString(document.documentElement.lang || 'de')).replace(/\{zeit\}/gi, new Date().toLocaleTimeString(document.documentElement.lang || 'de', { hour: '2-digit', minute: '2-digit' }));
import { handlePositions } from './viewer.js';

// Strich-Vereinfachung beim Absetzen: höchstens ~0,2 Bildschirmpixel Abweichung, sonst springt
// der Strich bei starkem Zoom sichtbar (feste 0,12 pt wären bei 800 % gut 2 px)
const simplifyTol = (viewer) => Math.min(0.12, 0.2 / (viewer.scale || 1));

export const DRAW_TOOLS = new Set(['pen', 'highlighter', 'eraser', 'line', 'arrow', 'rect', 'ellipse', 'stamp', 'note', 'polygon', 'measure', 'lasso', 'snapshot', 'zoom', 'fill']);
/** Werkzeuge, mit denen sich eine bestehende (Lasso-)Auswahl direkt greifen lässt */
const GRAB_TOOLS = new Set(['lasso', 'pen', 'highlighter', 'line', 'arrow', 'measure', 'rect', 'ellipse', 'polygon']);
export const TEXT_TOOLS = new Set(['text', 'textmark', 'textselect']);

export class Input {
  constructor(app) {
    this.app = app;
    this.drag = null;
    this.spaceDown = false;
  }

  /** Text zum Markieren: PDF-Text plus eigene Textfelder (Wörter aus dem DOM, in Seitenkoordinaten) */
  async textItemsAt(viewer, v, page) {
    const items = [...(await viewer.doc.textItems(page))];
    for (const a of page.annots) {
      const el = a.type === 'text' && viewer.objElement(page.id, a.id);
      if (!el) continue;
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), r = document.createRange();
      const n0 = items.length;
      for (let n; (n = walk.nextNode());) {
        for (const m of n.data.matchAll(/\S+\s*/g)) {
          r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length);
          const b = r.getBoundingClientRect();
          if (!b.width) continue;
          const [x0, y0] = viewer.toPage(v, b.left, b.top), [x1, y1] = viewer.toPage(v, b.right, b.bottom);
          items.push({ str: m[0], x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0), dir: 'h' });
        }
      }
      if (items.length > n0) items.at(-1).eol = true;
    }
    return items;
  }

  attach(viewer) {
    const el = viewer.el;
    // Stift in der Nähe: Browser darf nicht scrollen (bräche Striche und Verschieben ab). Finger scrollen weiter.
    el.addEventListener('pointerdown', () => this.app.focusViewer(viewer), true); // geteilte Ansicht: angetippte Hälfte ist aktiv
    const penNear = (e) => el.classList.toggle('pen-near', e.pointerType === 'pen');
    el.addEventListener('pointerover', penNear);
    // Zeiger zeigt, was das Gerät gerade tut: Maus wählt aus (Einstellung „Maus wählt aus“), Stift-Radierende radiert
    const devCur = (e) => {
      el.classList.toggle('dev-select', this.mouseSelects(e));
      el.classList.toggle('dev-eraser', this.eraserEnd(e));
    };
    el.addEventListener('pointerover', devCur);
    el.addEventListener('pointermove', devCur);
    el.addEventListener('pointerdown', penNear, true);
    el.addEventListener('lostpointercapture', () => { el.style.cursor = ''; });
    el.addEventListener('pointerleave', (e) => { if (e.pointerType === 'pen') el.classList.remove('pen-near'); this.ring?.remove(); });
    el.addEventListener('pointerdown', (e) => this.down(viewer, e));
    el.addEventListener('pointermove', (e) => this.move(viewer, e));
    el.addEventListener('pointerup', (e) => this.up(viewer, e));
    el.addEventListener('pointercancel', (e) => this.up(viewer, e, true));
    // beim Verschieben gescrollt (Mausrad, Rand): Auswahl bleibt am Zeiger
    el.addEventListener('scroll', () => { const d = this.drag; if (d?.kind === 'move' && d.started && d.viewer === viewer) this.moveSelection(d); }, { passive: true });
    el.addEventListener('contextmenu', (e) => this.context(viewer, e));
    el.addEventListener('dblclick', (e) => this.dblclick(viewer, e));
    // Zwei-Finger-Zoom (Touch)
    el.addEventListener('touchmove', (e) => {
      if (e.touches.length !== 2 || this.app.settings.gesturePinch === false) return;
      e.preventDefault();
      const [a, b] = e.touches;
      const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      const c = { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 };
      if (!this.pinch) {
        if (this.drag && this.drag.kind !== 'pan') this.up(viewer, { pointerId: this.drag.pointerId }, true);
        this.drag = null;
        this.app.laser.clear();
        this.pinch = { d, z: viewer.zoom, c };
      } else {
        // erst mit den Fingern verschieben, dann um ihren Mittelpunkt zoomen
        viewer.el.scrollLeft -= c.x - this.pinch.c.x;
        viewer.el.scrollTop -= c.y - this.pinch.c.y;
        this.pinch.c = c;
        viewer.setZoom(this.pinch.z * (d / this.pinch.d), c);
      }
    }, { passive: false });
    el.addEventListener('touchend', (e) => { if (e.touches.length < 2) this.pinch = null; });
  }

  get tool() { return this.app.tool; }
  mouseSelects(e) { return e.pointerType === 'mouse' && !!this.app.settings.mouseSelects && ['pen', 'highlighter', 'eraser'].includes(this.tool); }
  eraserEnd(e) { return e.pointerType === 'pen' && !!(e.buttons & 32) && (this.app.settings.penEraserEnd || 'eraser').startsWith('eraser'); }
  opts(t = this.tool) { return this.app.toolOpts[t] || {}; }

  down(viewer, e) {
    const app = this.app;
    cancelAnimationFrame(this.glide);
    // Handballen lag zuerst auf: Der Stift hat Vorrang
    if (e.pointerType === 'pen' && this.drag?.touch) this.up(this.drag.viewer, { pointerId: this.drag.pointerId }, true);
    if (this.drag) return;
    const pageEl = e.target.closest?.('.page');
    const v = pageEl && viewer.views.get(pageEl.dataset.id);
    const editingEl = viewer.editing && viewer.objElement(viewer.editing.pageId, viewer.editing.annotId);
    if (editingEl && editingEl.contains(e.target)) return; // Klick im Texteditor: Browser übernimmt

    // Pan: mittlere Taste, Leertaste oder Hand
    if (e.button === 1 || (e.button === 0 && (this.spaceDown || this.tool === 'hand'))) {
      e.preventDefault();
      this.startPan(viewer, e);
      return;
    }
    // Stift-Tasten (Einstellungen → Stift & Eingabe): Radierende (Stift umgedreht) und Seitentaste
    const S = app.settings;
    const eraserEnd = e.pointerType === 'pen' && !!(e.buttons & 32);
    const barrel = e.pointerType === 'pen' && !eraserEnd && (e.button === 2 || !!(e.buttons & 2));
    const barrelAct = S.penBarrel || 'context';
    if (e.button !== 0 && !eraserEnd && !(barrel && barrelAct !== 'context')) return;

    if (viewer.editing) app.text.finish();
    let tool = this.tool;
    let eraseMode = null;
    if (eraserEnd) {
      const m = S.penEraserEnd || 'eraser';
      if (m === 'none') return;
      if (m.startsWith('eraser')) { tool = 'eraser'; eraseMode = { 'eraser-point': 'point', 'eraser-stroke': 'stroke' }[m] || null; } else tool = m;
    } else if (barrel) {
      e.preventDefault();
      this.penBarrelAt = Date.now(); // Kontextmenü danach unterdrücken
      if (barrelAct === 'undo') { app.undo(); return; }
      if (barrelAct === 'redo') { app.redo(); return; }
      if (barrelAct.startsWith('eraser')) { tool = 'eraser'; eraseMode = { 'eraser-point': 'point', 'eraser-stroke': 'stroke' }[barrelAct] || null; } else tool = barrelAct;
    }
    if (tool === 'hand' && tool !== this.tool) { e.preventDefault(); this.startPan(viewer, e); return; }
    if (e.pointerType === 'mouse' && app.settings.mouseSelects && ['pen', 'highlighter', 'eraser'].includes(tool)) tool = 'select'; // Maus wählt aus, Stift zeichnet
    if (this.pinch) return;
    if (e.pointerType === 'touch' && app.settings.penOnly) { this.startPan(viewer, e); return; } // Finger scrollt

    if (!v) {
      if (tool === 'select') viewer.clearSelection();
      return;
    }
    const [x, y] = viewer.toPage(v, e.clientX, e.clientY);
    const page = viewer.doc.pageById(v.id);
    viewer.el.style.cursor = getComputedStyle(e.target).cursor; // während der Capture gilt der Zeiger der Ansicht, nicht der Seite
    viewer.el.setPointerCapture(e.pointerId);
    e.preventDefault();
    viewer.el.focus({ preventScroll: true });
    app.setActivePage(viewer, v.id);

    // Nach dem Lasso (auch per Stifttaste) sofort verschiebbar: Griff in die Auswahl, egal mit welchem Zeichenwerkzeug
    if (GRAB_TOOLS.has(tool) && viewer.selection.ids.size && !this.poly) {
      if (viewer.selection.pageId === v.id && (this.inSelection(viewer, x, y) || this.handleAt(viewer, x, y) >= 0)) {
        this.selectDown(viewer, v, page, x, y, e, true);
        return;
      }
      viewer.clearSelection();
    }

    switch (tool) {
      case 'pen':
      case 'highlighter': {
        const hl = tool === 'highlighter';
        const o = this.opts(tool);
        const edge = app.ruler?.edgeNear(e.clientX, e.clientY); // am Lineal: gerade Linie entlang der Kante
        const [ax, ay] = edge ? viewer.toPage(v, ...edge(e.clientX, e.clientY)) : [x, y];
        const a = {
          id: uid(), type: 'ink', color: o.color, width: o.width, hl, points: [[ax, ay, e.pressure || 0.5]],
          pressure: !hl && app.settings.pressure && e.pointerType === 'pen',
        };
        if (o.opacity && o.opacity < 1) a.opacity = o.opacity;
        this.drag = { kind: 'ink', viewer, v, a, pointerId: e.pointerId, snap: o.snap ? this.textItemsAt(viewer, v, page) : null, edge, at: [x, y] };
        this.inkSegment(this.drag, ax, ay, e.pressure || 0.5, true);
        if (e.pointerType === 'pen' && app.settings.penHaptics) { this.drag.haptic = true; platform.penHaptic(e.pointerId, hl ? 'pencil' : 'ink').catch(() => {}); }
        this.armShapeHold(this.drag, e.clientX, e.clientY);
        break;
      }
      case 'eraser':
        this.drag = { kind: 'erase', viewer, v, page, changed: false, pointerId: e.pointerId, mode: eraseMode };
        this.eraseAt(this.drag, x, y);
        break;
      case 'line':
      case 'arrow':
      case 'measure':
      case 'rect':
      case 'ellipse': {
        const o = this.opts(tool);
        const a = tool === 'line' || tool === 'arrow' || tool === 'measure'
          ? { id: uid(), type: 'line', arrow: tool === 'arrow', x1: x, y1: y, x2: x, y2: y, color: o.color, width: o.width, ...(tool === 'measure' ? { measure: true, scale: o.scale || 1 } : {}) }
          : { id: uid(), type: tool, x, y, w: 0, h: 0, color: o.color, width: o.width, fill: o.fill ? o.color : null };
        this.drag = { kind: 'shape', viewer, v, a, x0: x, y0: y, pointerId: e.pointerId };
        break;
      }
      case 'text': {
        const hit = seenAt(page.annots, x, y).find((a) => a.type === 'text' && hitTest(a, x, y, 2));
        if (hit) app.text.edit(viewer, v.id, hit.id, e.clientX, e.clientY);
        else app.text.create(viewer, v.id, x, y);
        break;
      }
      case 'note': {
        const hit = seenAt(page.annots, x, y).find((a) => a.type === 'note' && hitTest(a, x, y, 2));
        if (hit) app.openNote(viewer, v.id, hit.id);
        else {
          viewer.doc.checkpoint();
          const a = { id: uid(), type: 'note', x: x - 11, y: y - 11, color: this.opts('note').color, text: '', created: new Date().toISOString() };
          page.annots.push(a);
          viewer.redrawPage(v.id);
          app.openNote(viewer, v.id, a.id, true);
        }
        break;
      }
      case 'stamp': {
        const o = this.opts('stamp');
        const hgt = o.size || 28;
        const text = stampText(o.text);
        const w = measureStamp(text, hgt, o.plain);
        viewer.doc.checkpoint();
        page.annots.push({ id: uid(), type: 'stamp', text, color: o.color, plain: o.plain || undefined, x: x - w / 2, y: y - hgt / 2, w, h: hgt });
        viewer.redrawPage(v.id);
        break;
      }
      case 'laser':
        this.drag = { kind: 'laser', viewer, v, pointerId: e.pointerId };
        app.laser.held = true;
        app.laser.point(e.clientX, e.clientY);
        break;
      case 'fill':
        fillAt(app, viewer, v.id, x, y);
        break;
      case 'polygon':
        this.polyClick(viewer, v, page, x, y);
        break;
      case 'textmark':
      case 'textselect': {
        const d = (this.drag = { kind: 'textsel', tool, viewer, v, page, x0: x, y0: y, x1: x, y1: y, items: null, pointerId: e.pointerId });
        this.textItemsAt(viewer, v, page).then((items) => { d.items = items; if (this.drag === d) this.previewTextSel(d); });
        break;
      }
      case 'lasso': {
        this.drag = { kind: 'lasso', viewer, v, page, pts: [[x, y]], el: null, pointerId: e.pointerId };
        break;
      }
      case 'snapshot':
      case 'zoom':
        this.drag = { kind: tool, viewer, v, page, x0: x, y0: y, el: null, pointerId: e.pointerId, alt: e.altKey || e.ctrlKey, cx: e.clientX, cy: e.clientY };
        break;
      case 'select':
      default:
        this.selectDown(viewer, v, page, x, y, e);
    }
  }

  /** Liegt der Punkt in der Auswahl-Box (mit etwas Rand, damit auch dünne Striche greifbar sind)? */
  inSelection(viewer, x, y) {
    const u = viewer.selectionBox();
    if (!u) return false;
    const m = 8 / viewer.scale;
    return x >= u.x - m && x <= u.x + u.w + m && y >= u.y - m && y <= u.y + u.h + m;
  }

  /** Größen-Griff am Punkt (Index) oder -1. Kleine Auswahl: nur Ecken und nur von außen, sonst ließe sie sich nicht verschieben. */
  handleAt(viewer, x, y) {
    const u = viewer.selectionBox();
    if (!u) return -1;
    const s = viewer.scale, t = 7 / s;
    const small = Math.min(u.w, u.h) * s < 48;
    if (small && x > u.x && x < u.x + u.w && y > u.y && y < u.y + u.h) return -1;
    const CORNERS = new Set([0, 2, 5, 7]); // Reihenfolge wie in handlePositions
    return handlePositions(u).findIndex(([hx, hy], i) => Math.abs(hx - x) <= t && Math.abs(hy - y) <= t && (!small || CORNERS.has(i)));
  }

  /** keepSel: innerhalb der Auswahl immer die ganze Auswahl greifen, auch wenn dort etwas anderes liegt */
  selectDown(viewer, v, page, x, y, e, keepSel = false) {
    const app = this.app;
    const tol = 4 / viewer.zoom;
    if (!keepSel && app.text.toggleTodoAt(viewer, v, e.clientX, e.clientY, x, y)) return;
    // Griffe der aktuellen Auswahl
    if (viewer.selection.pageId === v.id && viewer.selection.ids.size) {
      const u = viewer.selectionBox();
      const sel = viewer.selectedAnnots();
      const canResize = !(sel.length === 1 && sel[0].type === 'note');
      if (canResize) {
        const hi = this.handleAt(viewer, x, y);
        if (hi >= 0) {
          this.drag = { kind: 'resize', viewer, v, page, hi, u, x0: x, y0: y, orig: JSON.stringify(sel), started: false, pointerId: e.pointerId };
          return;
        }
      }
    }
    const inSel = viewer.selection.pageId === v.id && this.inSelection(viewer, x, y);
    let hit = keepSel && inSel ? null : seenAt(page.annots, x, y).find((a) => hitTest(a, x, y, tol));
    if (!hit && inSel) hit = viewer.selectedAnnots()[0]; // irgendwo in der Auswahl-Box: ganze Auswahl verschieben
    if (hit) {
      app.lastClick = null;
      let ids = viewer.selection.pageId === v.id ? new Set(viewer.selection.ids) : new Set();
      if (e.shiftKey || e.ctrlKey) {
        ids.has(hit.id) ? ids.delete(hit.id) : ids.add(hit.id);
      } else if (!ids.has(hit.id)) ids = new Set([hit.id]);
      viewer.setSelection(v.id, ids);
      const sel = viewer.selectedAnnots();
      this.drag = { kind: 'move', viewer, v, page, x0: x, y0: y, orig: JSON.stringify(sel), u: unionBox(sel.map(bbox)), started: false, pointerId: e.pointerId, alt: e.altKey, cx0: e.clientX, cy0: e.clientY };
    } else {
      if (!e.shiftKey) viewer.clearSelection();
      app.lastClick = { viewer, pageId: v.id, x, y };
      this.drag = { kind: 'marquee', viewer, v, page, x0: x, y0: y, el: null, pointerId: e.pointerId };
    }
  }

  move(viewer, e) {
    const app = this.app;
    // Laser folgt: gedrückt immer (nur diesem Zeiger); sonst Maus/Stift, wenn „immer sichtbar“ eingestellt. Finger nur gedrückt, nie beim Zwei-Finger-Zoom
    const ld = this.drag?.kind === 'laser' && this.drag;
    if (this.tool === 'laser' && !this.pinch && (ld ? e.pointerId === ld.pointerId : e.pointerType !== 'touch' && app.settings.laserMode === 'always')) {
      for (const ce of e.getCoalescedEvents?.() || []) app.laser.point(ce.clientX, ce.clientY);
      app.laser.point(e.clientX, e.clientY);
    }
    this.showRing(viewer, e);
    const pl = this.poly;
    if (pl && pl.viewer === viewer && !this.drag) {
      const [px, py] = viewer.toPage(pl.v, e.clientX, e.clientY);
      viewer.drawAnnots(pl.v, { ...pl.a, points: [...pl.a.points, [px, py, 0.5]] });
    }
    const d = this.drag;
    if (!d || d.viewer !== viewer) return;
    if (d.kind === 'pan') {
      if (e.pointerId !== d.pointerId) return;
      const dt = e.timeStamp - d.t;
      if (dt > 0) { d.vx = (e.clientX - d.lx) / dt; d.vy = (e.clientY - d.ly) / dt; d.lx = e.clientX; d.ly = e.clientY; d.t = e.timeStamp; }
      viewer.el.scrollLeft = d.sl - (e.clientX - d.cx);
      viewer.el.scrollTop = d.st - (e.clientY - d.cy);
      return;
    }
    if (e.pointerId !== d.pointerId) return;
    const [x, y] = viewer.toPage(d.v, e.clientX, e.clientY);
    switch (d.kind) {
      case 'ink': {
        const evs = e.getCoalescedEvents?.()?.length ? e.getCoalescedEvents() : [e]; // leer bei nachgebauten Ereignissen
        d.at = [x, y];
        if (d.edge?.curved) { // Kreis: Punkte auf dem Bogen sammeln
          for (const ce of evs) d.a.points.push([...viewer.toPage(d.v, ...d.edge(ce.clientX, ce.clientY)), d.a.points[0][2]]);
          viewer.drawAnnots(d.v, d.a);
        } else if (d.edge) {
          const [rx, ry] = viewer.toPage(d.v, ...d.edge(e.clientX, e.clientY));
          d.a.points = [d.a.points[0], [rx, ry, d.a.points[0][2]]];
          viewer.drawAnnots(d.v, d.a);
          d.straight = true;
        } else if (d.shape) {
          this.stretchShape(d, x, y, e.shiftKey);
        } else if (e.shiftKey) {
          // gerade Linie
          const p0 = d.a.points[0];
          d.a.points = [p0, [x, y, e.pressure || 0.5]];
          viewer.drawAnnots(d.v, d.a);
          d.straight = true;
        } else if (d.straight) {
          d.a.points.push([x, y, e.pressure || 0.5]);
          viewer.drawAnnots(d.v, d.a);
        } else {
          for (const ce of evs) {
            const [cx, cy] = viewer.toPage(d.v, ce.clientX, ce.clientY);
            this.inkSegment(d, cx, cy, ce.pressure || 0.5);
          }
          this.armShapeHold(d, e.clientX, e.clientY);
        }
        break;
      }
      case 'erase':
        for (const ce of e.getCoalescedEvents?.() || [e]) {
          const [cx, cy] = viewer.toPage(d.v, ce.clientX, ce.clientY);
          this.eraseAt(d, cx, cy);
        }
        break;
      case 'shape': {
        const a = d.a;
        if (a.type === 'line') {
          let x2 = x, y2 = y;
          if (e.shiftKey) {
            const ang = Math.round(Math.atan2(y - d.y0, x - d.x0) / (Math.PI / 4)) * (Math.PI / 4);
            const len = Math.hypot(x - d.x0, y - d.y0);
            x2 = d.x0 + Math.cos(ang) * len;
            y2 = d.y0 + Math.sin(ang) * len;
          }
          a.x2 = x2; a.y2 = y2;
        } else {
          let w = x - d.x0, hh = y - d.y0;
          if (e.shiftKey) { const m = Math.max(Math.abs(w), Math.abs(hh)); w = Math.sign(w || 1) * m; hh = Math.sign(hh || 1) * m; }
          a.x = Math.min(d.x0, d.x0 + w); a.y = Math.min(d.y0, d.y0 + hh); a.w = Math.abs(w); a.h = Math.abs(hh);
        }
        viewer.drawAnnots(d.v, a);
        break;
      }
      case 'move': {
        const dx = x - d.x0, dy = y - d.y0;
        if (!d.started) {
          if (Math.hypot(dx, dy) * viewer.scale < 3) return;
          d.started = true;
          viewer.doc.checkpoint();
          if (d.alt) {
            // Alt+Ziehen = Duplikat
            const copies = JSON.parse(d.orig).map((a) => ({ ...a, id: uid() }));
            d.page.annots = putOnTop(d.page.annots, copies);
            d.orig = JSON.stringify(copies);
            viewer.setSelection(d.v.id, copies.map((c) => c.id));
          }
          else {
            // geteiltes Element: beim Ziehen wieder eins, die Nachbarseite zeigt ihren Teil als Gast
            const sel = JSON.parse(d.orig);
            viewer.dropParts(sel);
            for (const a of sel) delete a.split;
            d.orig = JSON.stringify(sel);
          }
          d.home = { id: d.v.id, annots: d.page.annots };
        }
        d.cx = e.clientX; d.cy = e.clientY;
        this.moveSelection(d);
        this.autoScroll(d);
        break;
      }
      case 'resize': {
        if (!d.started) {
          d.started = true;
          viewer.doc.checkpoint();
        }
        let { x: x0, y: y0, w, h: hh } = d.u;
        let x1 = x0 + w, y1 = y0 + hh;
        const hi = d.hi;
        if ([0, 3, 5].includes(hi)) x0 = Math.min(x, x1 - 4);
        if ([2, 4, 7].includes(hi)) x1 = Math.max(x, x0 + 4);
        if ([0, 1, 2].includes(hi)) y0 = Math.min(y, y1 - 4);
        if ([5, 6, 7].includes(hi)) y1 = Math.max(y, y0 + 4);
        const sel = JSON.parse(d.orig);
        const lock = ratioLocked(sel, this.app.settings);
        const keepRatio = lock !== e.shiftKey; // Umschalt kehrt die Einstellung um
        if (keepRatio && [0, 2, 5, 7].includes(hi) && d.u.w && d.u.h) {
          // Größe ändert sich nur, wenn der Zeiger in beide Richtungen zugleich nach außen (bzw. innen) geht – also diagonal;
          // reines Hoch/Runter oder Links/Rechts an der Ecke lässt die Größe stehen
          const { w: W, h: H } = d.u;
          const left = [0, 5].includes(hi), top = [0, 2].includes(hi);
          const ax = left ? d.u.x + W : d.u.x, ay = top ? d.u.y + H : d.u.y; // feste Gegenecke
          const tx = (x - ax) / (left ? -W : W), ty = (y - ay) / (top ? -H : H);
          const t = Math.max(4 / Math.min(W, H), tx > 1 && ty > 1 ? Math.min(tx, ty) : tx < 1 && ty < 1 ? Math.max(tx, ty) : 1);
          x0 = left ? ax - W * t : ax; x1 = x0 + W * t;
          y0 = top ? ay - H * t : ay; y1 = y0 + H * t;
        }
        this.applyTransform(d, { x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
        viewer.syncSplit(d.v.id);
        break;
      }
      case 'textsel':
        d.x1 = x; d.y1 = y;
        this.previewTextSel(d);
        break;
      case 'lasso': {
        d.pts.push([x, y]);
        if (!d.el) {
          d.el = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
          d.el.setAttribute('class', 'lasso');
          d.el.innerHTML = '<polygon/>';
          d.v.selL.append(d.el);
        }
        const s = viewer.scale;
        d.el.firstChild.setAttribute('points', d.pts.map(([px, py]) => px * s + ',' + py * s).join(' '));
        break;
      }
      case 'snapshot':
      case 'zoom':
      case 'marquee': {
        const r = { x: Math.min(d.x0, x), y: Math.min(d.y0, y), w: Math.abs(x - d.x0), h: Math.abs(y - d.y0) };
        if (!d.el) { d.el = document.createElement('div'); d.el.className = 'marquee' + (d.kind === 'snapshot' ? ' snap' : ''); d.v.selL.append(d.el); }
        const s = viewer.scale;
        Object.assign(d.el.style, { left: r.x * s + 'px', top: r.y * s + 'px', width: r.w * s + 'px', height: r.h * s + 'px' });
        d.r = r;
        break;
      }
    }
  }

  /** Auswahl unter den Zeiger schieben – auch über Seitengrenzen: sie gehört der Seite, auf der der größte Teil liegt,
   *  und was darüber hinausragt, zeigen die Nachbarseiten als Gast */
  moveSelection(d) {
    const { viewer } = d;
    const [x, y] = viewer.toPage(d.v, d.cx, d.cy);
    let to = { ...d.u, x: d.u.x + x - d.x0, y: d.u.y + y - d.y0 };
    const r0 = d.v.el.getBoundingClientRect();
    // sichtbare Seiten mit ihrer Lage relativ zur aktuellen (in pt) und der Überdeckung mit der Auswahl
    const near = [...new Set([d.v.id, ...viewer.visible])].map((id) => viewer.views.get(id)).filter(Boolean).map((v) => {
      const r = v.el.getBoundingClientRect();
      const ox = (r.left - r0.left) / viewer.scale - v.x + d.v.x, oy = (r.top - r0.top) / viewer.scale - v.y + d.v.y; // Abstand der Nullpunkte
      const w = Math.min(to.x + to.w, ox + v.x + v.w) - Math.max(to.x, ox + v.x), h = Math.min(to.y + to.h, oy + v.y + v.h) - Math.max(to.y, oy + v.y);
      return { v, ox, oy, hit: r.width > 0 && w > 0 && h > 0, area: Math.max(w, 0.01) * Math.max(h, 0.01) };
    });
    let best = near[0]; // bei Gleichstand (und zwischen den Seiten) bleibt die aktuelle Seite
    for (const n of near) if (n.hit && (!best.hit || n.area > best.area + 0.01)) best = n;
    if (best.v !== d.v) {
      const from = d.v, { ox, oy } = best, u = { ...d.u, x: d.u.x - ox, y: d.u.y - oy };
      const sel = JSON.parse(d.orig);
      for (const a of sel) transformAnnot(a, d.u, u);
      const ids = new Set(sel.map((a) => a.id));
      d.page.annots = d.page.annots.filter((a) => !ids.has(a.id));
      d.v = best.v;
      d.page = viewer.doc.pageById(d.v.id);
      // zurück auf der Ausgangsseite: alte Ebenen-Reihenfolge wiederherstellen
      d.page.annots = d.v.id === d.home.id ? d.home.annots : putOnTop(d.page.annots, sel);
      d.orig = JSON.stringify(sel);
      d.u = u; d.x0 -= ox; d.y0 -= oy;
      to = { ...to, x: to.x - ox, y: to.y - oy };
      for (const n of near) { n.ox -= ox; n.oy -= oy; }
      viewer.setSelection(d.v.id, ids);
      viewer.redrawPage(from.id);
    }
    this.applyTransform(d, to);
    const moved = viewer.selectedAnnots();
    // Seiten stoßen hier ohne Spalt aneinander, sonst fehlte dem geteilten Element ein Streifen
    const flush = (o, own, other) => (o >= own ? own : o <= -other ? -other : o);
    for (const n of near) {
      const bx = n.v.x - d.v.x, by = n.v.y - d.v.y; // von den Nullpunkten zu den Seitenecken
      const ox = flush(n.ox + bx, d.v.w, n.v.w) - bx, oy = flush(n.oy + by, d.v.h, n.v.h) - by;
      const guests = n.v !== d.v && n.hit ? moved.map((a) => {
        const id = ((d.guestIds ||= {})[n.v.id + a.id] ||= uid()); // gleich bleibend, sonst würde je Bewegung alles neu angelegt
        const c = { ...structuredClone(a), id, split: { ox, oy, of: a.id } };
        transformAnnot(c, to, { ...to, x: to.x - ox, y: to.y - oy });
        return c;
      }) : null;
      if (guests || n.v.guests) this.setGuests(viewer, n.v, guests);
    }
  }

  /** Auf der Seitengrenze losgelassen: Gäste bleiben als verbundene Gegenstücke auf ihrer Seite */
  splitDropped(d) {
    const { viewer } = d;
    const changed = new Set();
    for (const a of viewer.selectedAnnots()) {
      if (a.type === 'note') continue; // Symbol, kein Inhalt zum Teilen
      const parts = [];
      for (const v of viewer.views.values()) {
        const g = v.guests?.find((q) => q.split.of === a.id);
        if (g && boxIntersects(g, v)) parts.push([v, g]);
      }
      if (!parts.length) continue;
      const ids = [a.id, ...parts.map(([, g]) => g.id)];
      const link = (q, ox, oy) => { q.split = { self: q.id, with: ids.filter((id) => id !== q.id), ox, oy }; };
      link(a, 0, 0);
      for (const [v, g] of parts) {
        link(g, g.split.ox, g.split.oy);
        const page = viewer.doc.pageById(v.id);
        page.annots = putOnTop(page.annots, [g]);
        changed.add(v.id);
      }
    }
    return changed;
  }

  setGuests(viewer, v, guests) {
    v.guests = guests;
    if (v.pdfScale) viewer.drawAnnots(v);
    viewer.renderObjects(v);
  }

  /** Beim Verschieben am oberen/unteren Rand mitscrollen, damit auch Seiten außerhalb des Bildes erreichbar sind */
  autoScroll(d) {
    if (d.raf || d.viewer.solo) return;
    const { el } = d.viewer;
    const step = () => {
      d.raf = 0;
      if (this.drag !== d) return;
      const r = el.getBoundingClientRect(), cs = getComputedStyle(el), zone = 30; // Innenabstand = Höhe der Leisten über dem Dokument
      const up = r.top + parseFloat(cs.paddingTop) + zone - d.cy, down = d.cy - (r.bottom - parseFloat(cs.paddingBottom) - zone);
      // nur in Ziehrichtung, sonst liefe die Seite schon beim Greifen am Rand weg
      const left = r.left + parseFloat(cs.paddingLeft) + zone - d.cx, right = d.cx - (r.right - parseFloat(cs.paddingRight) - zone);
      const by = up > 0 && d.cy < d.cy0 ? -up : down > 0 && d.cy > d.cy0 ? down : 0;
      const bx = left > 0 && d.cx < d.cx0 ? -left : right > 0 && d.cx > d.cx0 ? right : 0;
      if (!by && !bx) return;
      const st = el.scrollTop, sl = el.scrollLeft, pace = (n) => Math.sign(n) * Math.min(24, 2 + Math.abs(n) / 4);
      if (by) el.scrollTop += pace(by);
      if (bx) el.scrollLeft += pace(bx);
      if (el.scrollTop === st && el.scrollLeft === sl) return; // sonst zieht das Scroll-Ereignis die Auswahl nach
      d.raf = requestAnimationFrame(step);
    };
    d.raf = requestAnimationFrame(step);
  }

  applyTransform(d, to) {
    const orig = JSON.parse(d.orig);
    const byId = new Map(orig.map((a) => [a.id, a]));
    d.page.annots = d.page.annots.map((a) => {
      const o = byId.get(a.id);
      if (!o) return a;
      const c = structuredClone(o);
      transformAnnot(c, d.u, to);
      if (a.z == null) delete c.z; else c.z = a.z; // Stapel gilt je Seite
      return c;
    });
    d.viewer.drawAnnots(d.v);
    d.viewer.renderObjects(d.v);
    d.viewer.renderSelection();
  }

  up(viewer, e, cancel = false) {
    const d = this.drag;
    if (!d || d.viewer !== viewer) return;
    if (e.pointerId !== d.pointerId) return;
    if (d.touch && !cancel && e.timeStamp - d.t < 60) this.startGlide(viewer.el, d.vx, d.vy);
    this.drag = null;
    viewer.el.classList.remove('panning');
    try { viewer.el.releasePointerCapture(e.pointerId); } catch {}
    const doc = viewer.doc;
    switch (d.kind) {
      case 'laser':
        this.app.laser.held = false;
        break;
      case 'ink': {
        if (d.haptic) platform.penHaptic(e.pointerId, 'stop').catch(() => {}); // auch bei Abbruch
        if (cancel) { clearTimeout(d.holdT); viewer.drawAnnots(d.v); break; }
        this.finishInk(d);
        break;
      }
      case 'erase':
        cancelAnimationFrame(d.raf);
        if (d.changed) {
          if (d.gone) viewer.dropParts(d.gone);
          // Masken von den gemeinsam genutzten Spur-Objekten lösen; Unsichtbares weg, Masken auf die Umgebung kürzen
          const page = d.v && viewer.doc.pageById(d.v.id);
          if (page && d.cutIds) {
            for (const a of page.annots) if (d.cutIds.has(a.id) && a.cut) a.cut = a.cut.map((c) => ({ r: c.r, e: c.e, pts: c.pts.slice() }));
            page.annots = cleanCuts(page.annots, uid, d.cutIds);
          }
          viewer.redrawPage(d.v.id);
        }
        break;
      case 'shape': {
        const b = bbox(d.a);
        if (Math.max(b.w, b.h) - d.a.width < 2 || cancel) { viewer.drawAnnots(d.v); break; }
        doc.checkpoint();
        doc.pageById(d.v.id).annots.push(d.a);
        viewer.redrawPage(d.v.id);
        break;
      }
      case 'move':
        cancelAnimationFrame(d.raf);
        if (d.started) for (const id of this.splitDropped(d)) this.app.onPageChanged(doc, id, viewer);
        for (const v of viewer.views.values()) if (v.guests) this.setGuests(viewer, v, null);
        if (d.started) { doc.markDirty(); viewer.redrawPage(d.v.id); } // markDirty: Autospeichern kann mitten im Ziehen gelaufen sein
        break;
      case 'resize':
        if (d.started) viewer.redrawPage(d.v.id);
        break;
      case 'textsel': {
        d.v.selL.querySelectorAll('.text-sel').forEach((el) => el.remove());
        const sel = d.items && selectText(d.items, [d.x0, d.y0], [d.x1, d.y1]);
        if (!sel || cancel) { viewer.drawAnnots(d.v); break; }
        if (d.tool === 'textselect') {
          navigator.clipboard.writeText(sel.text).then(() => toast('Text kopiert ✓'), () => toast('Kopieren nicht möglich', true));
          for (const r of sel.rects) this.textSelBox(d, r, true);
          setTimeout(() => d.v.selL.querySelectorAll('.text-sel').forEach((el) => el.remove()), 900);
          break;
        }
        const o = this.opts('textmark');
        doc.checkpoint();
        d.page.annots.push({ id: uid(), type: 'markup', style: o.style || 'highlight', color: o.color, rects: sel.rects, text: sel.text });
        viewer.redrawPage(d.v.id);
        break;
      }
      case 'lasso': {
        d.el?.remove();
        if (d.pts.length < 3 || cancel) break;
        const ids = d.page.annots.filter((a) => {
          const b = bbox(a);
          if (pointInPoly(b.x + b.w / 2, b.y + b.h / 2, d.pts)) return true;
          // Textfeld: es reicht, den geschriebenen Text einzukreisen (Box kann viel breiter sein)
          if (a.type !== 'text') return false; // sonst warf `false.textContent.trim()` und die ganze Auswahl brach ab
          const el = viewer.objElement(d.v.id, a.id);
          if (!el?.textContent.trim()) return false;
          const range = document.createRange();
          range.selectNodeContents(el);
          const r = range.getBoundingClientRect();
          const [tx, ty] = viewer.toPage(d.v, r.left + r.width / 2, r.top + r.height / 2);
          return pointInPoly(tx, ty, d.pts);
        }).map((a) => a.id);
        viewer.setSelection(d.v.id, ids);
        break;
      }
      case 'snapshot': {
        d.el?.remove();
        if (cancel || !d.r || d.r.w < 4 || d.r.h < 4) break;
        this.snapshot(viewer, d.page, d.r);
        break;
      }
      case 'zoom': {
        d.el?.remove();
        if (cancel) break;
        if (!d.r || d.r.w * viewer.scale < 8) {
          viewer.setZoom(viewer.zoom * (d.alt ? 1 / 1.5 : 1.5), { x: d.cx, y: d.cy });
        } else {
          const z = Math.min(viewer.el.clientWidth / (d.r.w * viewer.scale / viewer.zoom), viewer.el.clientHeight / (d.r.h * viewer.scale / viewer.zoom)) * 0.95;
          viewer.setZoom(z);
          requestAnimationFrame(() => {
            viewer.el.scrollLeft = d.v.el.offsetLeft + (d.r.x - d.v.x + d.r.w / 2) * viewer.scale - viewer.el.clientWidth / 2;
            viewer.el.scrollTop = d.v.el.offsetTop + (d.r.y - d.v.y + d.r.h / 2) * viewer.scale - viewer.el.clientHeight / 2;
          });
        }
        break;
      }
      case 'marquee': {
        d.el?.remove();
        if (d.r && (d.r.w > 2 || d.r.h > 2)) {
          const ids = d.page.annots.filter((a) => boxIntersects(a, d.r)).map((a) => a.id);
          const prev = e.shiftKey && viewer.selection.pageId === d.v.id ? [...viewer.selection.ids] : [];
          viewer.setSelection(d.v.id, [...prev, ...ids]);
          this.app.lastClick = null;
        }
        break;
      }
    }
  }

  dblclick(viewer, e) {
    if (this.tool === 'polygon') { this.finishPoly(); return; }
    if (this.tool !== 'select') return;
    // Seite über die Mausposition suchen: nach Zeiger-Erfassung ist e.target der ganze Viewer
    const pageEl = document.elementsFromPoint(e.clientX, e.clientY).find((n) => n.classList?.contains('page') && viewer.el.contains(n));
    const v = pageEl && viewer.views.get(pageEl.dataset.id);
    if (!v) return;
    const [x, y] = viewer.toPage(v, e.clientX, e.clientY);
    const page = viewer.doc.pageById(v.id);
    const hit = seenAt(page.annots, x, y).find((a) => ['text', 'note', 'stamp', 'label'].includes(a.type) && hitTest(a, x, y, 3));
    if (hit?.tex) return void import('./math.js').then((M) => M.formulaDialog(this.app, viewer, v.id, hit));
    if (!hit) {
      // Doppelklick auf leere Stelle = neues Textfeld
      this.app.text.create(viewer, v.id, x, y);
      return;
    }
    if (hit.type === 'text') this.app.text.edit(viewer, v.id, hit.id, e.clientX, e.clientY);
    else if (hit.type === 'note') this.app.openNote(viewer, v.id, hit.id);
    else if (hit.type === 'stamp') this.app.editStampText(viewer, v.id, hit.id);
    else if (hit.type === 'label') this.app.editLabel(viewer, v.id, hit.id);
  }

  /** Freihand → Form: Stift nach dem Zeichnen kurz still halten */
  armShapeHold(d, cx, cy) {
    const S = this.app.settings;
    if (d.a.hl || d.edge || (S.inkToShape ?? 'hold') !== 'hold') return;
    // Zittern innerhalb der Toleranz gilt als „still halten“
    if (d.holdAt && Math.hypot(cx - d.holdAt[0], cy - d.holdAt[1]) <= (S.shapeHoldTol ?? 4)) return;
    d.holdAt = [cx, cy];
    clearTimeout(d.holdT);
    d.holdT = setTimeout(() => {
      if (this.drag !== d || d.straight) return;
      const sh = inkToShape(d.a);
      if (!sh) return;
      d.shape = d.shape0 = sh;
      d.shapeAt = d.at;
      d.viewer.drawAnnots(d.v, sh);
    }, S.shapeHoldMs ?? 650);
  }

  /** Erkannte Form bei weiter gedrücktem Stift in Länge/Größe ziehen: die Seite, an der der Stift ist, folgt ihm */
  /** perfect (Umschalt): Kreis/Quadrat mit gleicher Breite und Höhe, Linie in 15°-Schritten */
  stretchShape(d, x, y, perfect) {
    const a = structuredClone(d.shape0);
    const dx = x - d.shapeAt[0], dy = y - d.shapeAt[1];
    if (a.type === 'line') {
      a.x2 += dx; a.y2 += dy;
      if (perfect) {
        const len = Math.hypot(a.x2 - a.x1, a.y2 - a.y1), step = Math.PI / 12;
        const ang = Math.round(Math.atan2(a.y2 - a.y1, a.x2 - a.x1) / step) * step;
        a.x2 = a.x1 + len * Math.cos(ang); a.y2 = a.y1 + len * Math.sin(ang);
      }
    } else {
      const b = bbox(a), to = { ...b };
      const right = d.shapeAt[0] >= b.x + b.w / 2, down = d.shapeAt[1] >= b.y + b.h / 2;
      to.w = Math.max(4, b.w + (right ? dx : -dx));
      to.h = Math.max(4, b.h + (down ? dy : -dy));
      if (perfect) to.w = to.h = Math.max(to.w, to.h);
      if (!right) to.x = b.x + b.w - to.w;
      if (!down) to.y = b.y + b.h - to.h;
      transformAnnot(a, b, to);
      a.width = d.shape0.width;
    }
    d.shape = a;
    d.viewer.drawAnnots(d.v, a);
  }

  /** Kreis in Radierer-Größe am Zeiger (auch bei umgedrehtem Stift) */
  showRing(viewer, e) {
    const erasing = this.drag?.kind === 'erase' || (this.tool === 'eraser' && e.pointerType !== 'touch' && !this.mouseSelects(e)) || this.eraserEnd(e);
    if (!erasing || (this.app.settings.cursors?.eraser || 'auto') !== 'auto') { this.ring?.remove(); return; }
    const ring = (this.ring ||= Object.assign(document.createElement('div'), { className: 'eraser-ring' }));
    if (!ring.isConnected) this.app.workspace.append(ring);
    const r = this.app.workspace.getBoundingClientRect(), s = (this.opts('eraser').width || 8) * viewer.scale;
    Object.assign(ring.style, { width: s + 'px', height: s + 'px', transform: `translate(${e.clientX - r.left - s / 2}px, ${e.clientY - r.top - s / 2}px)` });
  }

  async finishInk(d) {
    const { viewer, a } = d;
    const doc = viewer.doc;
    const page = doc.pageById(d.v.id);
    clearTimeout(d.holdT);
    const shape = d.shape || (!a.hl && !d.straight && this.app.settings.inkToShape === 'always' ? inkToShape(a) : null);
    if (shape) {
      doc.checkpoint();
      page.annots.push(shape);
      viewer.redrawPage(d.v.id);
      return;
    }
    // Durchstreich-Geste: Zickzack über Anmerkungen löscht diese
    if (!a.hl && this.app.settings.gestureStrike !== false && !d.straight && isScribble(a.points, this.app.settings.strikeTurns)) {
      const hits = page.annots.filter((q) => q.type !== 'image' && a.points.filter(([x, y]) => hitTest(q, x, y, 1)).length > 1);
      if (hits.length) {
        // zwei Schritte: 1× Rückgängig holt das Gelöschte zurück und lässt die Linie stehen, 2× entfernt auch sie
        a.points = simplify(a.points, simplifyTol(viewer)).map(([x, y, p]) => [+x.toFixed(2), +y.toFixed(2), +p.toFixed(2)]);
        doc.checkpoint();
        page.annots.push(a);
        doc.checkpoint();
        viewer.dropParts(hits);
        const del = new Set([a, ...hits].map((q) => q.id));
        page.annots = page.annots.filter((q) => !del.has(q.id));
        viewer.redrawPage(d.v.id);
        toast(`${hits.length} Anmerkung(en) durchgestrichen – Strg+Z holt sie zurück, deine Linie bleibt dann stehen`, false, 4000);
        return;
      }
    }
    const end = d.raw, lp = a.points[a.points.length - 1];
    if (end && !d.straight && Math.hypot(end[0] - lp[0], end[1] - lp[1]) > 0.2) a.points.push(end); // Stabilisator-Verzug am Ende ausgleichen
    let pts = simplify(a.points, simplifyTol(viewer));
    if (d.snap) {
      const mode = a.hl ? 'highlight' : this.opts(a.hl ? 'highlighter' : 'pen').snap;
      const r = snapStroke(await d.snap, pts, mode);
      if (r) { pts = r.pts; if (a.hl) a.width = r.h; }
    }
    a.points = pts.map(([x, y, p]) => [+x.toFixed(2), +y.toFixed(2), +p.toFixed(2)]);
    doc.checkpoint();
    page.annots.push(a);
    viewer.redrawPage(d.v.id);
  }

  previewTextSel(d) {
    d.v.selL.querySelectorAll('.text-sel').forEach((el) => el.remove());
    if (!d.items) return;
    const sel = selectText(d.items, [d.x0, d.y0], [d.x1, d.y1]);
    if (d.tool === 'textmark') {
      const o = this.opts('textmark');
      d.viewer.drawAnnots(d.v, sel ? { type: 'markup', style: o.style || 'highlight', color: o.color, rects: sel.rects } : null);
    } else if (sel) for (const r of sel.rects) this.textSelBox(d, r);
  }

  textSelBox(d, r, done) {
    const s = d.viewer.scale;
    const el = document.createElement('div');
    el.className = 'text-sel' + (done ? ' done' : '');
    Object.assign(el.style, { left: r.x * s + 'px', top: r.y * s + 'px', width: r.w * s + 'px', height: r.h * s + 'px' });
    d.v.selL.append(el);
  }

  /* ---------- Polygon (Klick für Klick) ---------- */
  polyClick(viewer, v, page, x, y) {
    const pl = this.poly;
    if (pl && (pl.viewer !== viewer || pl.v !== v)) this.finishPoly();
    if (!this.poly) {
      const o = this.opts('polygon');
      this.poly = { viewer, v, page, a: { id: uid(), type: 'ink', straight: true, points: [[x, y, 0.5]], color: o.color, width: o.width, fill: o.fill ? o.color : null } };
      return;
    }
    const pts = this.poly.a.points;
    const [fx, fy] = pts[0];
    if (pts.length >= 3 && Math.hypot(x - fx, y - fy) * viewer.scale < 10) { this.poly.a.closed = true; this.finishPoly(); return; }
    const l = pts[pts.length - 1];
    if (Math.hypot(x - l[0], y - l[1]) * viewer.scale > 2) pts.push([x, y, 0.5]);
  }

  finishPoly() {
    const pl = this.poly;
    if (!pl) return;
    this.poly = null;
    const a = pl.a;
    if (!a.closed) a.fill = null;
    a.points = a.points.map(([x, y]) => [+x.toFixed(2), +y.toFixed(2), 0.5]);
    if (a.points.length >= 2) {
      pl.viewer.doc.checkpoint();
      pl.page.annots.push(a);
      pl.viewer.redrawPage(pl.v.id);
    } else pl.viewer.drawAnnots(pl.v);
  }

  cancelPoly() {
    if (!this.poly) return false;
    const pl = this.poly;
    this.poly = null;
    pl.viewer.drawAnnots(pl.v);
    return true;
  }

  /* ---------- Schnappschuss → Zwischenablage ---------- */
  async snapshot(viewer, page, r) {
    try {
      const sc = 3;
      const own = page.kind === 'blank'; // Notizbuch-Seite: nur den Ausschnitt zeichnen (eine endlose Seite passt nicht in ein Bild)
      const full = await renderFullPage(viewer.doc, page, sc, own ? r : null);
      const c = document.createElement('canvas');
      c.width = Math.round(r.w * sc); c.height = Math.round(r.h * sc);
      const size = own ? r : viewer.doc.pageSize(page); // sehr große Seiten kommen kleiner zurück als verlangt
      c.getContext('2d').drawImage(full, own ? 0 : -r.x * sc, own ? 0 : -r.y * sc, size.w * sc, size.h * sc);
      const blob = await new Promise((res) => c.toBlob(res, 'image/png'));
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      this.app.snapshotData = c.toDataURL('image/png');
      toast('Ausschnitt kopiert ✓ – mit Strg+V als Bild einfügen');
    } catch (e) {
      console.error(e);
      toast('Schnappschuss fehlgeschlagen: ' + (e.message || e), true);
    }
  }

  startPan(viewer, e) {
    viewer.el.setPointerCapture(e.pointerId);
    viewer.el.classList.add('panning');
    this.drag = { kind: 'pan', viewer, cx: e.clientX, cy: e.clientY, sl: viewer.el.scrollLeft, st: viewer.el.scrollTop, pointerId: e.pointerId, touch: e.pointerType === 'touch', lx: e.clientX, ly: e.clientY, t: e.timeStamp, vx: 0, vy: 0 };
  }

  /** Nachlaufen nach dem Wischen mit dem Finger (vx, vy in px/ms) */
  startGlide(el, vx, vy) {
    let x = el.scrollLeft, y = el.scrollTop, t = performance.now();
    const step = (now) => {
      const dt = Math.min(40, Math.max(0, now - t));
      t = now;
      x -= vx * dt; y -= vy * dt;
      el.scrollLeft = x; el.scrollTop = y;
      const k = Math.exp(-dt / 325);
      vx *= k; vy *= k;
      if (Math.hypot(vx, vy) > 0.02) this.glide = requestAnimationFrame(step);
    };
    this.glide = requestAnimationFrame(step);
  }

  inkSegment(d, x, y, p, first = false) {
    const a = d.a;
    const pts = a.points;
    const last = pts[pts.length - 1];
    if (!first) {
      d.raw = [x, y, p];
      // Stabilisator (Einstellung „Glättung“): zieht den Punkt Richtung letzter Position
      const k = Math.min(0.85, (this.app.settings.inkSmoothing ?? 30) / 100);
      if (k > 0) { x = last[0] + (x - last[0]) * (1 - k); y = last[1] + (y - last[1]) * (1 - k); }
      if (Math.hypot(x - last[0], y - last[1]) < 0.25 / d.viewer.zoom) return;
      pts.push([x, y, p]);
    }
    // Live als Vektor: einmal pro Frame den ganzen Strich als SVG-Pfad setzen
    if (d.raf) return;
    d.raf = requestAnimationFrame(() => {
      d.raf = 0;
      if (this.drag !== d || d.shape) return;
      const g = (a.hl ? d.v.hlL : d.v.inkL).firstChild;
      if (g) g.innerHTML = inkSvg(widen(a, minWidth(d.viewer.scale)));
    });
  }

  eraseAt(d, x, y) {
    const o = this.opts('eraser');
    const r = (o.width || 8) / 2;
    const page = d.viewer.doc.pageById(d.v.id);
    const smooth = this.app.settings.eraserSmooth !== false;
    const cur = [+x.toFixed(2), +y.toFixed(2)], prev = d.prev || cur;
    d.prev = cur;
    let changed = false;
    const next = [], seen = new Set(seenAt(page.annots, ...cur, ...prev)); // unter einem Bild Verstecktes nicht unbemerkt löschen
    for (const a of page.annots) {
      if (a.type === 'text' || a.type === 'note' || a.type === 'image' || !seen.has(a)) { next.push(a); continue; }
      if ((d.mode || o.mode) === 'point' && a.type === 'ink') {
        const parts = eraseInkPart(a, prev[0], prev[1], x, y, r, smooth);
        if (parts) {
          changed = true;
          let first = true;
          const add = (points, cut) => { const id = first ? a.id : uid(); first = false; next.push({ ...a, id, points, cut, split: undefined }); (d.cutIds ||= new Set()).add(id); };
          if (!smooth) { for (const pts of parts) add(pts, a.cut); continue; }
          // je Bild ein neues Spurstück statt ein wachsendes: sonst ändert sich bei jedem Bild die Maske aller schon
          // berührten Striche (beim Loslassen fügt cleanCuts/trimCut die Stücke wieder zusammen)
          const cut = [...(a.cut || []), { r, e: (d.eid ||= uid()), pts: prev === cur ? [cur] : [prev, cur] }];
          // große Striche in Stücke teilen: neu gezeichnet wird immer die ganze Fläche des Strichs, bei 800 % über
          // eine halbe Seite ~0,5 s je Bild. Nicht bei durchscheinenden Strichen – überlappende Enden würden dunkler
          const size = 300 / (d.viewer.scale || 1), chunky = !a.fill && !a.hl && (a.opacity ?? 1) >= 1;
          for (const pts of parts) {
            const pieces = chunky ? chunkPoints(pts, size) : [pts];
            for (const q of pieces) add(q, pieces.length === 1 || eraseInkPart({ ...a, points: q }, prev[0], prev[1], x, y, r, true) ? cut : a.cut);
          }
          continue;
        }
      } else if (hitTest(a, x, y, r)) {
        changed = true;
        if (a.split) (d.gone ||= []).push(a);
        continue;
      }
      next.push(a);
    }
    if (changed) {
      if (!d.changed) d.viewer.doc.checkpoint();
      d.changed = true;
      page.annots = next;
      // einmal pro Bild neu zeichnen statt für jeden einzelnen Stiftpunkt
      d.raf ||= requestAnimationFrame(() => { d.raf = 0; d.viewer.drawAnnots(d.v, null, null, d.cutIds); d.viewer.renderObjects(d.v); });
    }
  }

  context(viewer, e) {
    if (Date.now() - (this.penBarrelAt || 0) < 1500) { e.preventDefault(); return; } // Seitentaste ist frei belegt
    const editingEl = viewer.editing && viewer.objElement(viewer.editing.pageId, viewer.editing.annotId);
    if (editingEl && editingEl.contains(e.target)) return; // Standardmenü mit Rechtschreibvorschlägen
    e.preventDefault();
    const pageEl = e.target.closest?.('.page');
    const v = pageEl && viewer.views.get(pageEl.dataset.id);
    if (!v) return;
    const app = this.app;
    const [x, y] = viewer.toPage(v, e.clientX, e.clientY);
    const page = viewer.doc.pageById(v.id);
    const hit = seenAt(page.annots, x, y).find((a) => hitTest(a, x, y, 4 / viewer.zoom));
    if (hit && !(viewer.selection.pageId === v.id && viewer.selection.ids.has(hit.id))) viewer.setSelection(v.id, [hit.id]);
    app.lastClick = { viewer, pageId: v.id, x, y };
    const hasSel = viewer.selection.ids.size > 0 && hit;
    const pi = viewer.doc.pageIndex(v.id);
    menu(e.clientX, e.clientY, [
      ...(hasSel ? [
        { label: 'Ausschneiden', icon: 'Scissors', kbd: 'Strg+X', onclick: () => app.cmd('cut') },
        { label: 'Kopieren', icon: 'Copy', kbd: 'Strg+C', onclick: () => app.cmd('copy') },
        { label: 'Duplizieren', icon: 'CopyPlus', kbd: 'Strg+D', onclick: () => app.cmd('duplicate') },
        { label: 'Löschen', icon: 'Trash2', kbd: 'Entf', onclick: () => app.cmd('delete') },
        ...(hit.tex ? [{ label: 'Formel ändern…', icon: 'Sigma', onclick: () => import('./math.js').then((M) => M.formulaDialog(app, viewer, v.id, hit)) }] : []),
        '-',
        { label: 'In den Vordergrund', icon: 'BringToFront', onclick: () => app.cmd('front') },
        { label: 'In den Hintergrund', icon: 'SendToBack', onclick: () => app.cmd('back') },
        '-',
      ] : []),
      { label: 'Einfügen', icon: 'ClipboardPaste', kbd: 'Strg+V', onclick: () => app.pasteFromMenu({ page: viewer.doc.pageById(v.id), x, y }) },
      { label: 'Textfeld hier', icon: 'Type', onclick: () => app.text.create(viewer, v.id, x, y) },
      '-',
      { label: `Seite ${pi + 1} drehen`, icon: 'RotateCw', onclick: () => app.pages.rotate([pi]) },
      ...(page.kind === 'blank' ? [{ label: 'Seitenhintergrund ändern…', icon: 'Grid3x3', onclick: () => app.pages.changePattern(pi, e.clientX, e.clientY) }] : []),
      { label: 'Leere Seite danach einfügen', icon: 'FilePlus', onclick: () => app.pages.insertBlank(pi + 1) },
      { label: 'Seite duplizieren', icon: 'Files', onclick: () => app.pages.duplicate(pi) },
      { label: 'Seite löschen', icon: 'FileX', onclick: () => app.pages.remove([pi]) },
    ]);
  }
}
