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

/** Kehrtwenden entlang einer Achse; ein Zug zählt erst ab 35 % der Gesamtlänge → [Indizes der Umkehrpunkte] */
function reversals(proj) {
  const ext = Math.max(...proj) - Math.min(...proj), min = ext * 0.35;
  const out = [];
  let dir = 0, ei = 0;
  proj.forEach((p, i) => {
    const d = p - proj[ei];
    if (!dir) { if (Math.abs(d) > min) { dir = Math.sign(d); ei = i; } }
    else if (d * dir > 0) ei = i;
    else if (Math.abs(d) > min) { out.push(ei); dir = -dir; ei = i; }
  });
  return { ext, idx: out };
}

/**
 * Durchstreich-Geste: Zickzack mit mindestens `need` Kehrtwenden.
 * Hin und her auf der Stelle zählt sofort; fortlaufendes Zickzack (/\/\/\) nur mit spitzen Ecken – Bögen sind Schreibschrift.
 */
export function isScribble(pts, need = 6) {
  if (pts.length < 8) return false;
  const n = pts.length;
  const mx = pts.reduce((s, p) => s + p[0], 0) / n, my = pts.reduce((s, p) => s + p[1], 0) / n;
  let xx = 0, yy = 0, xy = 0;
  for (const [x, y] of pts) { xx += (x - mx) ** 2; yy += (y - my) ** 2; xy += (x - mx) * (y - my); }
  const t = Math.atan2(2 * xy, xx - yy) / 2, c = Math.cos(t), s = Math.sin(t);
  const along = reversals(pts.map(([x, y]) => x * c + y * s));
  if (along.ext < 10) return false;
  if (along.idx.length >= need) return true;
  const across = reversals(pts.map(([x, y]) => y * c - x * s));
  if (across.ext < 8 || across.idx.length < need + 2) return false;
  // Spitze Ecken: Winkel zwischen den Zügen kurz vor und nach der Kehrtwende
  const at = (i, dir) => { // Punkt 25 % des Ausschlags entfernt
    let j = i;
    while (pts[j + dir] && Math.hypot(pts[j][0] - pts[i][0], pts[j][1] - pts[i][1]) < across.ext * 0.25) j += dir;
    return Math.atan2(pts[j][1] - pts[i][1], pts[j][0] - pts[i][0]);
  };
  const sharp = across.idx.filter((i) => { const d = Math.abs(at(i, 1) - at(i, -1)); return Math.min(d, 2 * Math.PI - d) < 0.95; });
  return sharp.length >= across.idx.length * 0.8;
}
