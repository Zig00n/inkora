// Auswahl von PDF-Text zwischen zwei Punkten (für Text markieren, Text kopieren, Auto-Snap).

function dist(it, x, y) {
  const dx = Math.max(it.x - x, 0, x - (it.x + it.w));
  const dy = Math.max(it.y - y, 0, y - (it.y + it.h));
  return Math.hypot(dx, dy * 2); // vertikal strenger, damit die richtige Zeile gewinnt
}

function nearest(items, x, y) {
  let best = -1, bd = Infinity;
  items.forEach((it, i) => {
    const d = dist(it, x, y);
    if (d < bd) { bd = d; best = i; }
  });
  return { i: best, d: bd };
}

function frac(it, x, y) {
  const f = it.dir === 'h' ? (x - it.x) / (it.w || 1) : (y - it.y) / (it.h || 1);
  return Math.max(0, Math.min(1, f));
}

/** Liefert {rects, text} für die Textauswahl von Punkt a nach Punkt b, oder null */
export function selectText(items, a, b, maxDist = 30) {
  if (!items.length) return null;
  let s = nearest(items, a[0], a[1]), e = nearest(items, b[0], b[1]);
  if (s.d > maxDist && e.d > maxDist) return null;
  let pa = a, pb = b;
  if (s.i > e.i) { [s, e] = [e, s]; [pa, pb] = [pb, pa]; }
  const rects = [];
  let text = '';
  for (let i = s.i; i <= e.i; i++) {
    const it = items[i];
    let f0 = i === s.i ? frac(it, pa[0], pa[1]) : 0;
    let f1 = i === e.i ? frac(it, pb[0], pb[1]) : 1;
    if (s.i === e.i && f1 < f0) [f0, f1] = [f1, f0];
    const n = it.str.length;
    const c0 = Math.floor(f0 * n + 0.3), c1 = Math.max(c0, Math.ceil(f1 * n - 0.3));
    if (c1 <= c0) continue;
    text += it.str.slice(c0, c1) + (it.eol && i !== e.i ? '\n' : '');
    if (!it.str.slice(c0, c1).trim()) continue;
    const r = it.dir === 'h'
      ? { x: it.x + (it.w * c0) / n, y: it.y, w: (it.w * (c1 - c0)) / n, h: it.h }
      : { x: it.x, y: it.y + (it.h * c0) / n, w: it.w, h: (it.h * (c1 - c0)) / n };
    // an vorheriges Rechteck derselben Zeile anhängen
    const last = rects[rects.length - 1];
    if (last && it.dir === 'h' && Math.abs(last.y - r.y) < r.h * 0.4 && Math.abs(last.h - r.h) < r.h * 0.5 && r.x - (last.x + last.w) < r.h * 1.5 && r.x >= last.x) {
      const y0 = Math.min(last.y, r.y), y1 = Math.max(last.y + last.h, r.y + r.h);
      last.w = r.x + r.w - last.x; last.y = y0; last.h = y1 - y0;
    } else rects.push(r);
  }
  return rects.length ? { rects: rects.map((r) => ({ x: +r.x.toFixed(2), y: +r.y.toFixed(2), w: +r.w.toFixed(2), h: +r.h.toFixed(2) })), text } : null;
}

/** Auto-Snap: gerader, waagrechter Strich unter/auf einer Textzeile → Linie an Textunterkante/-mitte.
 *  mode: underline | strike | highlight. Liefert {pts, h} oder null */
export function snapStroke(items, pts, mode = 'underline') {
  if (pts.length < 2) return null;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const len = x1 - x0;
  if (len < 12 || y1 - y0 > Math.max(6, len * 0.12)) return null; // nicht gerade genug
  const ym = (y0 + y1) / 2;
  const line = items.filter((it) => it.dir === 'h' && it.x < x1 && it.x + it.w > x0 && it.str.trim() &&
    (mode !== 'underline' ? ym > it.y && ym < it.y + it.h : ym > it.y + it.h * 0.5 && ym < it.y + it.h * 1.6));
  if (!line.length) return null;
  const ref = line.reduce((m, it) => (it.h > m.h ? it : m));
  const sameRow = line.filter((it) => Math.abs(it.y - ref.y) < ref.h * 0.4);
  const tx0 = Math.max(x0, Math.min(...sameRow.map((it) => it.x)));
  const tx1 = Math.min(x1, Math.max(...sameRow.map((it) => it.x + it.w)));
  if (tx1 - tx0 < 4) return null;
  const y = mode === 'highlight' ? ref.y + ref.h / 2 : mode === 'strike' ? ref.y + ref.h * 0.55 : ref.y + ref.h * 0.98;
  return { pts: [[tx0, y, 0.5], [tx1, y, 0.5]], h: ref.h };
}

/** Durchstreich-Geste: Zickzack mit ≥ 4 Richtungswechseln */
export function isScribble(pts) {
  if (pts.length < 8) return false;
  let turns = 0, dir = 0, acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i][0] - pts[i - 1][0];
    acc += dx;
    if (Math.abs(acc) < 3) continue;
    const d = Math.sign(acc);
    if (dir && d !== dir) turns++;
    dir = d; acc = 0;
  }
  return turns >= 4;
}
