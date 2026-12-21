// Eingefügte Bilder nachträglich zuschneiden. Das Originalbild bleibt erhalten, gespeichert wird nur der Ausschnitt:
// a.crop = { x, y, w, h } als Anteile (0–1) des ganzen Bildes.
import { h, iconBtn, clamp } from './util.js';
import { handlePositions } from './viewer.js';

const CURSORS = ['nwse', 'ns', 'nesw', 'ew', 'ew', 'nesw', 'ns', 'nwse']; // Reihenfolge wie handlePositions

export function startCrop(viewer, pageId, a) {
  const v = viewer.views.get(pageId), doc = viewer.doc;
  const c = a.crop || { x: 0, y: 0, w: 1, h: 1 };
  // ganzes Bild und Ausschnitt in Seiten-Koordinaten
  const full = { w: a.w / c.w, h: a.h / c.h };
  full.x = a.x - c.x * full.w; full.y = a.y - c.y * full.h;
  let r = { x: a.x, y: a.y, w: a.w, h: a.h };

  // Prozent der Seite: zoomt ohne weiteres Zutun mit
  const place = (el, b, ox = v.x, oy = v.y, W = v.w, H = v.h) => Object.assign(el.style, { left: ((b.x - ox) / W) * 100 + '%', top: ((b.y - oy) / H) * 100 + '%', width: (b.w / W) * 100 + '%', height: (b.h / H) * 100 + '%' });
  const shade = h('div.crop-shade');
  const img = h('div.crop-img', {}, h('img', { src: doc.assets[a.asset], draggable: false }), shade);
  const frame = h('div.crop-frame');
  const handles = CURSORS.map((cur) => h('div.sel-handle', { style: { cursor: cur + '-resize' } }));
  frame.append(...handles);
  const menu = h('div.sel-menu', {},
    iconBtn('Check', 'Zuschneiden übernehmen (Enter)', () => finish(true), { small: true }),
    iconBtn('RotateCcw', 'Ganzes Bild wiederherstellen', () => { r = { ...full }; update(); }, { small: true }),
    iconBtn('X', 'Abbrechen (Esc)', () => finish(false), { small: true }));
  const root = h('div.crop', {}, img, frame, menu);

  const update = () => {
    place(img, full);
    place(shade, r, full.x, full.y, full.w, full.h);
    place(frame, r);
    handlePositions({ x: 0, y: 0, w: 100, h: 100 }).forEach(([x, y], i) => Object.assign(handles[i].style, { left: x + '%', top: y + '%' }));
    // Leiste über dem Ausschnitt, sonst darunter, sonst darin; nie außerhalb der Seite
    const s = viewer.scale, mh = menu.offsetHeight, mw = menu.offsetWidth;
    const rx = r.x - v.x, ry = r.y - v.y;
    let top = ry * s - mh - 14;
    if (top < 2) top = (ry + r.h) * s + 14;
    if (top + mh > v.h * s - 2) top = Math.max(2, ry * s + 12);
    menu.style.top = top + 'px';
    menu.style.left = clamp((rx + r.w / 2) * s - mw / 2, 2, Math.max(2, v.w * s - mw - 2)) + 'px';
  };

  let drag = null;
  root.addEventListener('pointerdown', (e) => {
    e.stopPropagation(); // sonst griffe das aktive Werkzeug
    if (e.button || drag || menu.contains(e.target)) return;
    const hi = handles.indexOf(e.target);
    if (hi < 0 && e.target !== frame) return;
    e.preventDefault();
    const [x, y] = viewer.toPage(v, e.clientX, e.clientY);
    drag = { id: e.pointerId, hi, x, y, r };
    root.setPointerCapture(e.pointerId);
  });
  root.addEventListener('pointermove', (e) => {
    e.stopPropagation();
    if (e.pointerId !== drag?.id) return;
    const [x, y] = viewer.toPage(v, e.clientX, e.clientY), dx = x - drag.x, dy = y - drag.y, { hi, r: o } = drag;
    const fx1 = full.x + full.w, fy1 = full.y + full.h;
    if (hi < 0) r = { ...o, x: clamp(o.x + dx, full.x, fx1 - o.w), y: clamp(o.y + dy, full.y, fy1 - o.h) };
    else {
      const mw = Math.min(16 / viewer.scale, o.w), mh = Math.min(16 / viewer.scale, o.h); // kleinster Ausschnitt
      let x0 = o.x, y0 = o.y, x1 = o.x + o.w, y1 = o.y + o.h;
      if ([0, 3, 5].includes(hi)) x0 = clamp(x0 + dx, full.x, x1 - mw);
      if ([2, 4, 7].includes(hi)) x1 = clamp(x1 + dx, x0 + mw, fx1);
      if ([0, 1, 2].includes(hi)) y0 = clamp(y0 + dy, full.y, y1 - mh);
      if ([5, 6, 7].includes(hi)) y1 = clamp(y1 + dy, y0 + mh, fy1);
      r = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    }
    update();
  });
  const stop = (e) => { e.stopPropagation(); if (e.pointerId === drag?.id) drag = null; };
  root.addEventListener('pointerup', stop);
  root.addEventListener('pointercancel', stop);
  for (const t of ['dblclick', 'contextmenu']) root.addEventListener(t, (e) => { e.stopPropagation(); e.preventDefault(); });

  const outside = (e) => { if (!root.contains(e.target)) finish(true); };
  const key = (e) => {
    if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return;
    const undo = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z';
    const own = e.key === 'Enter' || e.key === 'Escape' || undo;
    if (own) { e.preventDefault(); e.stopImmediatePropagation(); }
    finish(!undo && e.key !== 'Escape'); // andere Tasten (z. B. Strg+S): erst übernehmen, dann normal weiter
  };
  const ro = new ResizeObserver(update); // Zoom
  let done = false;
  function finish(apply) {
    if (done) return;
    done = true;
    ro.disconnect();
    document.removeEventListener('pointerdown', outside, true);
    window.removeEventListener('keydown', key, true);
    root.remove();
    v.el.classList.remove('cropping');
    const cur = doc.pageById(pageId)?.annots.find((q) => q.id === a.id);
    if (!apply || !cur || (r.x === a.x && r.y === a.y && r.w === a.w && r.h === a.h)) return;
    doc.checkpoint();
    const n = { x: (r.x - full.x) / full.w, y: (r.y - full.y) / full.h, w: r.w / full.w, h: r.h / full.h };
    if (n.w > 0.999 && n.h > 0.999) delete cur.crop; else cur.crop = n;
    Object.assign(cur, r);
    viewer.redrawPage(pageId);
  }

  v.el.append(root);
  v.el.classList.add('cropping');
  document.addEventListener('pointerdown', outside, true);
  window.addEventListener('keydown', key, true);
  ro.observe(v.el);
  update();
}
