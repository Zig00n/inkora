// Fülleimer: geschlossene Formen, geschlossene Freihand-Striche und von mehreren Strichen umschlossene Flächen füllen.
import { uid, toast } from './util.js';
import { bbox, boxIntersects, drawAnnot, isHl, pointInPoly, simplify, stacks } from './draw.js';

const PX = 2; // Auflösung der Flächensuche (Pixel pro pt)

function contains(a, x, y) {
  if (a.type === 'ink') return !a.hl && a.points.length > 2 && pointInPoly(x, y, a.points);
  if (a.type !== 'rect' && a.type !== 'ellipse') return false;
  const { x: bx, y: by, w, h } = bbox(a);
  if (a.type === 'rect') return x >= bx && x <= bx + w && y >= by && y <= by + h;
  return Math.hypot((x - bx - w / 2) / (w / 2 || 1), (y - by - h / 2) / (h / 2 || 1)) <= 1;
}

function isClosed(a) {
  if (a.type !== 'ink' || a.closed) return true;
  const p = a.points, l = p[p.length - 1];
  const b = bbox(a);
  return Math.hypot(p[0][0] - l[0], p[0][1] - l[1]) <= Math.max(a.width * 1.5, 4, Math.min(b.w, b.h) * 0.08);
}

/** Umschlossene Fläche um (x, y) → Vieleck in Seitenkoordinaten; null = offen; 'line' = auf einem Strich */
export function enclosedArea(page, full, x, y) { // full: Fläche der Seite { x, y, w, h }
  // sehr große Seiten: nur die Umgebung absuchen, sonst wird das Bild zu grob
  const R = 900, big = full.w * full.h > 4 * R * R;
  const ox = big ? Math.max(full.x, x - R) : full.x, oy = big ? Math.max(full.y, y - R) : full.y;
  const size = big ? { w: Math.min(full.x + full.w, x + R) - ox, h: Math.min(full.y + full.h, y + R) - oy } : full;
  const k = Math.min(PX, Math.sqrt(6e6 / (size.w * size.h)));
  const W = Math.ceil(size.w * k), H = Math.ceil(size.h * k);
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.setTransform(k, 0, 0, k, -ox * k, -oy * k);
  for (const a of page.annots) {
    if (!['ink', 'line', 'rect', 'ellipse'].includes(a.type) || isHl(a) || !a.width) continue;
    drawAnnot(ctx, { ...a, fill: null, opacity: 1, dash: false });
  }
  const px = ctx.getImageData(0, 0, W, H).data;
  const sx = Math.round((x - ox) * k), sy = Math.round((y - oy) * k);
  if (sx < 1 || sy < 1 || sx >= W - 1 || sy >= H - 1) return null;
  if (px[(sy * W + sx) * 4 + 3] > 60) return 'line';
  const mask = new Uint8Array(W * H);
  const stack = [sy * W + sx];
  mask[stack[0]] = 1;
  let x0 = sx, x1 = sx, y0 = sy, y1 = sy;
  while (stack.length) {
    const i = stack.pop(), ix = i % W, iy = (i / W) | 0;
    if (!ix || !iy || ix === W - 1 || iy === H - 1) return null; // Rand erreicht: nicht geschlossen
    if (ix < x0) x0 = ix;
    if (ix > x1) x1 = ix;
    if (iy < y0) y0 = iy;
    if (iy > y1) y1 = iy;
    for (const j of [i - 1, i + 1, i - W, i + W]) if (!mask[j] && px[j * 4 + 3] <= 60) { mask[j] = 1; stack.push(j); }
  }
  // etwas unter die Striche wachsen lassen, damit kein weißer Saum bleibt
  for (let n = 0; n < 2; n++) {
    x0 = Math.max(1, x0 - 1); y0 = Math.max(1, y0 - 1); x1 = Math.min(W - 2, x1 + 1); y1 = Math.min(H - 2, y1 + 1);
    const add = [];
    for (let iy = y0; iy <= y1; iy++) for (let ix = x0; ix <= x1; ix++) {
      const i = iy * W + ix;
      if (!mask[i] && (mask[i - 1] || mask[i + 1] || mask[i - W] || mask[i + W])) add.push(i);
    }
    for (const i of add) mask[i] = 1;
  }
  // Außenkante verfolgen (Moore-Nachbarschaft)
  let start = -1;
  for (let i = y0 * W; start < 0; i++) if (mask[i]) start = i;
  const D = [1, 1 + W, W, W - 1, -1, -1 - W, -W, 1 - W];
  const pts = [];
  let cur = start, d = 7;
  for (let guard = 0; guard < W * H; guard++) {
    pts.push([ox + ((cur % W) + 0.5) / k, oy + (((cur / W) | 0) + 0.5) / k, 0.5]);
    const from = d % 2 ? (d + 6) % 8 : (d + 7) % 8;
    let s = 0;
    while (s < 8 && !mask[cur + D[(from + s) % 8]]) s++;
    if (s === 8) break;
    d = (from + s) % 8;
    cur += D[d];
    if (cur === start) break;
  }
  return pts.length < 4 ? null : simplify(pts, 0.35).map(([qx, qy, p]) => [+qx.toFixed(2), +qy.toFixed(2), p]);
}

/** Klick mit dem Fülleimer */
export function fillAt(app, viewer, pageId, x, y) {
  const doc = viewer.doc, page = doc.pageById(pageId);
  const o = app.toolOpts.fill;
  const area = (a) => { const b = bbox(a); return b.w * b.h; };
  const inside = page.annots.filter((a) => contains(a, x, y)).sort((a, b) => area(a) - area(b));
  const paint = (a) => {
    doc.checkpoint();
    if (a.fill === o.color && a.fillOp === o.opacity) { delete a.fillOp; a.fill = null; } // gleiche Farbe nochmal = wieder leer
    else { a.fill = o.color; a.fillOp = o.opacity; }
    // geleerte reine Füllfläche ganz entfernen
    if (!a.fill && a.type === 'ink' && !a.width) page.annots = page.annots.filter((q) => q !== a);
    viewer.redrawPage(pageId);
  };
  const closed = inside.find(isClosed);
  if (closed) return paint(closed);
  const region = enclosedArea(page, { x: page.x || 0, y: page.y || 0, ...doc.pageSize(page) }, x, y);
  if (Array.isArray(region)) {
    doc.checkpoint();
    const a = { id: uid(), type: 'ink', straight: true, closed: true, points: region, color: o.color, width: 0, fill: o.color, fillOp: o.opacity };
    // unter alle Striche, aber über ein nach vorn geholtes Bild an dieser Stelle
    const g = stacks(page.annots).reverse().find((g) => g.some((q) => boxIntersects(q, bbox(a)))), z = g ? g.reduce((m, q) => Math.max(m, q.z || 0), 0) : 0;
    if (z) a.z = z;
    page.annots.splice(z ? page.annots.indexOf(g[0]) : 0, 0, a);
    viewer.redrawPage(pageId);
    return;
  }
  const open = inside[0];
  if (!open) return toast(region === 'line' ? 'Bitte in die Fläche klicken, nicht auf die Linie' : 'Hier ist keine geschlossene Fläche', true);
  if (app.fillWarned === open.id) { app.fillWarned = null; return paint(open); }
  app.fillWarned = open.id;
  toast('Die Form ist nicht geschlossen. Nochmal klicken, um sie trotzdem zu füllen.', true, 4500);
}
