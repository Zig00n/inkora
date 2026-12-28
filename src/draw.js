// Zeichnen von Anmerkungen auf Canvas + Treffertest + Geometrie.

const imgCache = new WeakMap(); // Dokument -> Map(Bildnummer -> { src, img }): dieselbe Nummer kann in zwei Dokumenten vorkommen

function cached(doc, id) {
  let m = imgCache.get(doc);
  if (!m) imgCache.set(doc, (m = new Map()));
  const src = doc.assets[id];
  let e = m.get(id);
  if (e?.src !== src || !e) {
    m.set(id, (e = { src, img: new Image() }));
    if (src) e.img.src = src;
  }
  return e.img;
}
export function getImage(doc, assetId, onLoad) {
  const img = cached(doc, assetId);
  if (img.complete && img.naturalWidth) return img;
  if (onLoad) img.addEventListener('load', () => onLoad(), { once: true });
  return null;
}
/** Wartet, bis diese Bilder zum Zeichnen bereit sind */
export const loadImages = (doc, ids) => Promise.all([...new Set(ids)].map((id) => cached(doc, id).decode().catch(() => {})));

export const PATTERNS = {
  blank: 'Leer',
  lined: 'Liniert',
  narrow: 'Liniert (eng)',
  grid: 'Kariert',
  grid10: 'Kariert (1 cm)',
  dots: 'Punktraster',
  music: 'Notenlinien',
  cornell: 'Cornell-Notizen',
};

/** Eigener Hintergrund: steckt als Objekt direkt in der Seite, damit die Datei überall gleich aussieht */
export const CUSTOM_PATTERN = { name: 'Eigener Hintergrund', type: 'lines', step: 8, color: '#c9d3e3', lw: 0.6, margin: 0, top: 20, bottom: 12, paper: '#ffffff' };
export const patternLabel = (p) => (p && typeof p === 'object' ? p.name : PATTERNS[p] || p);
export const patternKey = (p) => (p && typeof p === 'object' ? JSON.stringify(p) : p || '');
/** Liste der Hintergründe zur Auswahl (vorgefertigte als Schlüssel, eigene als Objekt) */
export const patternList = (s) => s.patterns || Object.keys(PATTERNS);

/** Musterlinien in Seiten-Koordinaten (y nach unten) – genutzt für Bildschirm UND PDF-Export. */
/** endless: endlose Seite (siehe endlessShapes); clip: Punkte nur in diesem Ausschnitt erzeugen */
export function patternShapes(pattern, w, h, { endless = false, clip = null, at, gap } = {}) {
  if (endless) return endlessShapes(pattern, clip || { x: 0, y: 0, w, h }, at, gap);
  const lines = [], dots = [];
  const light = '#c9d3e3', red = '#f0a8a8';
  const mm = 72 / 25.4;
  const inX = (x) => !clip || (x > clip.x - 5 && x < clip.x + clip.w + 5), inY = (y) => !clip || (y > clip.y - 5 && y < clip.y + clip.h + 5);
  if (pattern && typeof pattern === 'object') {
    const c = pattern.color || light, lw = +pattern.lw || 0.6, step = Math.max(2, +pattern.step || 8) * mm;
    const top = (+pattern.top || 0) * mm, bottom = h - (+pattern.bottom || 0) * mm;
    if (pattern.type === 'lines') for (let y = top || step; y <= bottom; y += step) lines.push({ x1: 0, y1: y, x2: w, y2: y, c, lw });
    if (pattern.type === 'grid') {
      for (let x = step; x < w; x += step) lines.push({ x1: x, y1: top, x2: x, y2: bottom, c, lw });
      for (let y = top || step; y <= bottom; y += step) lines.push({ x1: 0, y1: y, x2: w, y2: y, c, lw });
    }
    if (pattern.type === 'dots') for (let x = step; x < w; x += step) if (inX(x)) for (let y = top || step; y <= bottom; y += step) if (inY(y)) dots.push({ x, y, r: lw, c });
    if (+pattern.margin > 0) lines.push({ x1: pattern.margin * mm, y1: 0, x2: pattern.margin * mm, y2: h, c: pattern.marginColor || red, lw: 0.9 });
    return { lines, dots };
  }
  if (pattern === 'lined' || pattern === 'narrow' || pattern === 'cornell') {
    const step = pattern === 'narrow' ? 7 * mm : 9 * mm;
    const top = pattern === 'cornell' ? 30 * mm : 25 * mm;
    const bottom = pattern === 'cornell' ? h - 45 * mm : h - 12 * mm;
    for (let y = top; y <= bottom; y += step) lines.push({ x1: 0, y1: y, x2: w, y2: y, c: light, lw: 0.7 });
    if (pattern === 'cornell') {
      lines.push({ x1: 62 * mm, y1: top - step, x2: 62 * mm, y2: bottom, c: red, lw: 1 });
      lines.push({ x1: 0, y1: bottom + 4 * mm, x2: w, y2: bottom + 4 * mm, c: red, lw: 1 });
    } else {
      lines.push({ x1: 25 * mm, y1: 0, x2: 25 * mm, y2: h, c: red, lw: 0.9 });
    }
  } else if (pattern === 'grid' || pattern === 'grid10') {
    const step = pattern === 'grid10' ? 10 * mm : 5 * mm;
    for (let x = step; x < w; x += step) lines.push({ x1: x, y1: 0, x2: x, y2: h, c: light, lw: 0.5 });
    for (let y = step; y < h; y += step) lines.push({ x1: 0, y1: y, x2: w, y2: y, c: light, lw: 0.5 });
  } else if (pattern === 'dots') {
    const step = 5 * mm;
    for (let x = step; x < w; x += step) if (inX(x)) for (let y = step; y < h; y += step) if (inY(y)) dots.push({ x, y, r: 0.7, c: '#a9b4c6' });
  } else if (pattern === 'music') {
    const space = 2 * mm, staffGap = 14 * mm;
    for (let y = 22 * mm; y + 4 * space < h - 15 * mm; y += 4 * space + staffGap) {
      for (let k = 0; k < 5; k++) lines.push({ x1: 15 * mm, y1: y + k * space, x2: w - 15 * mm, y2: y + k * space, c: '#8892a3', lw: 0.6 });
    }
  }
  return { lines, dots };
}

/** Hintergrund einer endlosen Seite: läuft in alle Richtungen weiter, ohne Kopf- und Fußbereich, und wird nur für den
 *  Bereich B berechnet. at: ursprüngliche Lage der Ecke (0, 0), wenn die Seite zum Speichern verschoben wurde – sonst
 *  rutschte das Gitter unter der Schrift weg. gap: sind die Linien enger (weit herausgezoomt), nur jede 2., 5., 10. … */
function endlessShapes(pattern, B, [ax, ay] = [0, 0], gap = 0) {
  const lines = [], dots = [], mm = 72 / 25.4, light = '#c9d3e3', red = '#f0a8a8';
  const steps = (first, step, from, size) => {
    step *= [1, 2, 5, 10, 20, 50, 100].find((n) => step * n >= gap) || 200;
    const out = [];
    for (let i = Math.ceil((from - first) / step); first + i * step <= from + size; i++) out.push(first + i * step);
    return out;
  };
  const xs = (first, step) => steps(first - ax, step, B.x, B.w), ys = (first, step) => steps(first - ay, step, B.y, B.h);
  const row = (y, c, lw) => lines.push({ x1: B.x, y1: y, x2: B.x + B.w, y2: y, c, lw });
  const col = (x, c, lw) => lines.push({ x1: x, y1: B.y, x2: x, y2: B.y + B.h, c, lw });
  const edge = (x, c, lw) => { if (x - ax >= B.x && x - ax <= B.x + B.w) col(x - ax, c, lw); }; // Randlinie
  const grid = (sx, sy, r, c) => {
    while ((B.w / sx) * (B.h / sx) > 2e6) sx *= 2; // riesige Seiten: nicht mehr Punkte, als ein PDF-Programm noch zeichnet
    const Y = ys(sy, sx); for (const x of xs(sx, sx)) for (const y of Y) dots.push({ x, y, r, c });
  };
  if (pattern && typeof pattern === 'object') {
    const c = pattern.color || light, lw = +pattern.lw || 0.6, step = Math.max(2, +pattern.step || 8) * mm, first = (+pattern.top || 0) * mm || step;
    if (pattern.type === 'grid') for (const x of xs(step, step)) col(x, c, lw);
    if (pattern.type === 'lines' || pattern.type === 'grid') for (const y of ys(first, step)) row(y, c, lw);
    if (pattern.type === 'dots') grid(step, first, lw, c);
    if (+pattern.margin > 0) edge(pattern.margin * mm, pattern.marginColor || red, 0.9);
  } else if (pattern === 'lined' || pattern === 'narrow' || pattern === 'cornell') {
    for (const y of ys((pattern === 'cornell' ? 30 : 25) * mm, (pattern === 'narrow' ? 7 : 9) * mm)) row(y, light, 0.7);
    if (pattern === 'cornell') edge(62 * mm, red, 1); else edge(25 * mm, red, 0.9);
  } else if (pattern === 'grid' || pattern === 'grid10') {
    const step = (pattern === 'grid10' ? 10 : 5) * mm;
    for (const x of xs(step, step)) col(x, light, 0.5);
    for (const y of ys(step, step)) row(y, light, 0.5);
  } else if (pattern === 'dots') grid(5 * mm, 5 * mm, 0.7, '#a9b4c6');
  else if (pattern === 'music') {
    const space = 2 * mm, all = 4 * space;
    for (const y of steps(22 * mm - ay, all + 14 * mm, B.y - all, B.h + all)) for (let k = 0; k < 5; k++) if (y + k * space >= B.y && y + k * space <= B.y + B.h) row(y + k * space, '#8892a3', 0.6);
  }
  return { lines, dots };
}

export function drawPattern(ctx, pattern, w, h, opts) {
  ctx.fillStyle = pattern?.paper || '#fff';
  const f = opts?.clip || { x: 0, y: 0, w, h };
  ctx.fillRect(f.x, f.y, f.w, f.h);
  const { lines, dots } = patternShapes(pattern, w, h, opts);
  for (const l of lines) {
    ctx.strokeStyle = l.c;
    ctx.lineWidth = l.lw;
    ctx.beginPath();
    ctx.moveTo(l.x1, l.y1);
    ctx.lineTo(l.x2, l.y2);
    ctx.stroke();
  }
  for (const d of dots) {
    ctx.fillStyle = d.c;
    ctx.beginPath();
    ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
    ctx.fill();
  }
}

/* ---------- Striche ---------- */
export function strokePath(ctx, pts) {
  ctx.beginPath();
  if (pts.length === 1) {
    ctx.moveTo(pts[0][0], pts[0][1]);
    ctx.lineTo(pts[0][0] + 0.01, pts[0][1]);
    return;
  }
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2;
    ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
  }
  const l = pts[pts.length - 1];
  ctx.lineTo(l[0], l[1]);
}

/** Dichte, geglättete Mittellinie (gleiche Kurve wie strokePath), Druck geglättet. */
function centerline(pts) {
  // Stift drückt beim Aufsetzen/Abheben kaum: dünne Enden auf fast den üblichen Druck anheben, sonst laufen Striche spitz aus
  const ps = pts.map((q) => q[2]).sort((a, b) => a - b), m = ps[ps.length >> 1] * 0.85;
  let P = pts.map((q) => [q[0], q[1], q[2]]);
  for (let i = 0; i < P.length && P[i][2] < m; i++) P[i][2] = m;
  for (let i = P.length - 1; i >= 0 && P[i][2] < m; i--) P[i][2] = m;
  for (let k = 0; k < 4; k++) {
    const S = P;
    P = S.map((q, i) => [q[0], q[1], (S[Math.max(0, i - 1)][2] + 2 * q[2] + S[Math.min(S.length - 1, i + 1)][2]) / 4]);
  }
  const out = [P[0]];
  const add = (x, y, p) => {
    const l = out[out.length - 1];
    if (Math.hypot(x - l[0], y - l[1]) > 0.05) out.push([x, y, p]);
  };
  let s = P[0], len = 0;
  for (let i = 1; i < P.length; i++) len += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
  const fine = Math.max(0.6, len / 20000); // Striche über 4 m Länge gröber, sonst rechnet sich die App an einem fest
  for (let i = 1; i < P.length - 1; i++) {
    const c = P[i], e = [(c[0] + P[i + 1][0]) / 2, (c[1] + P[i + 1][1]) / 2, (c[2] + P[i + 1][2]) / 2];
    const n = Math.max(2, Math.ceil((Math.hypot(c[0] - s[0], c[1] - s[1]) + Math.hypot(e[0] - c[0], e[1] - c[1])) / fine));
    for (let k = 1; k <= n; k++) {
      const t = k / n, u = 1 - t;
      add(u * u * s[0] + 2 * u * t * c[0] + t * t * e[0], u * u * s[1] + 2 * u * t * c[1] + t * t * e[1], u * s[2] + t * e[2]);
    }
    s = e;
  }
  const l = P[P.length - 1];
  add(l[0], l[1], l[2]);
  return out;
}

/** Dicke Stifte reagieren schwächer auf Druck, sonst springt die Breite sichtbar */
export const pressureWidth = (w, p) => {
  const k = Math.max(0, Math.min(1, (w - 4) / 16));
  return w * ((0.35 + 1.1 * p) * (1 - k) + (0.75 + 0.3 * p) * k);
};

/** Umriss eines Strichs mit variabler Breite (Druck) als Polygon inkl. runder Enden. */
export function inkOutline(pts, width) {
  const c = centerline(pts);
  const r = (q) => pressureWidth(width, q[2]) / 2;
  const circle = (q, out = []) => { for (let k = 0; k < 24; k++) { const t = (k / 24) * Math.PI * 2; out.push([q[0] + Math.cos(t) * r(q), q[1] + Math.sin(t) * r(q)]); } return out; };
  if (c.length < 2) return circle(c[0]);
  const L = [], R = [];
  const ang = [];
  for (let i = 0; i < c.length; i++) {
    const a = c[Math.max(0, i - 1)], b = c[Math.min(c.length - 1, i + 1)];
    const t = Math.atan2(b[1] - a[1], b[0] - a[0]);
    ang.push(t);
    const nx = -Math.sin(t), ny = Math.cos(t), rr = r(c[i]);
    L.push([c[i][0] + nx * rr, c[i][1] + ny * rr]);
    R.push([c[i][0] - nx * rr, c[i][1] - ny * rr]);
  }
  const cap = (q, a0, out) => { for (let k = 1; k < 12; k++) { const t = a0 - (Math.PI * k) / 12; out.push([q[0] + Math.cos(t) * r(q), q[1] + Math.sin(t) * r(q)]); } };
  const poly = [...L];
  cap(c[c.length - 1], ang[ang.length - 1] + Math.PI / 2, poly);
  for (let i = R.length - 1; i >= 0; i--) poly.push(R[i]);
  cap(c[0], ang[0] - Math.PI / 2, poly);
  return poly;
}

/**
 * Druck-Strich als Polygone (zusammen „nonzero“ füllen). Dünn: ein Umriss.
 * Dick: Kreise + Verbindungsstücke mit gleichem Drehsinn – ein einzelner Umriss überschlägt sich in Kurven und löscht sich dort aus.
 */
export function inkPolys(pts, width) {
  if (width < 4) return [inkOutline(pts, width)];
  const c = centerline(pts), out = [];
  const r = (q) => pressureWidth(width, q[2]) / 2;
  let last = null;
  c.forEach((q, i) => {
    const rq = r(q);
    const d = last ? Math.hypot(q[0] - last[0], q[1] - last[1]) : 0;
    if (last && i < c.length - 1 && d < rq * 0.25) return;
    const n = Math.max(20, Math.min(48, Math.round(rq * 2)));
    out.push(Array.from({ length: n }, (_, k) => { const t = (k / n) * Math.PI * 2; return [q[0] + Math.cos(t) * rq, q[1] + Math.sin(t) * rq]; }));
    if (d) {
      const nx = -(q[1] - last[1]) / d, ny = (q[0] - last[0]) / d, rl = r(last);
      out.push([[last[0] - nx * rl, last[1] - ny * rl], [q[0] - nx * rq, q[1] - ny * rq], [q[0] + nx * rq, q[1] + ny * rq], [last[0] + nx * rl, last[1] + ny * rl]]);
    }
    last = q;
  });
  return out;
}

/** Deckkraft der Füllung: Fülleimer speichert sie eigens, sonst zart */
export const fillAlpha = (a) => a.fillOp ?? (a.opacity ?? 1) * 0.35;

/** Freihand-Strich als SVG-Element (Vektor – scharf in jedem Zoom). Gleiche Kurve wie drawInk. */
const n2 = (v) => Math.round(v * 100) / 100;
const attr = (c) => String(c || '#000').replace(/["<>&]/g, '');
const num = (v) => +v || 0; // Zahlen landen im Markup: nie Text aus einer Datei hineinlassen
/** Radier-Maske als SVG-Pfade (schwarz = weg) */
const cutPaths = (cuts) => cuts.map((c) => `<path d="${c.pts.map(([x, y], i) => (i ? 'L' : 'M') + n2(x) + ' ' + n2(y)).join('')}${c.pts.length === 1 ? 'h0.01' : ''}" fill="none" stroke="#000" stroke-width="${num(2 * c.r)}" stroke-linecap="round" stroke-linejoin="round"/>`).join('');

export function inkSvg(a) {
  if (!a.points?.length) return '';
  if (!a.cut?.length) return inkSvgPlain(a);
  const b = bbox(a), m = (a.width || 0) + 2;
  const box = `x="${n2(b.x - m)}" y="${n2(b.y - m)}" width="${n2(b.w + 2 * m)}" height="${n2(b.h + 2 * m)}"`;
  // feste ID: gleicher Strich → gleiches Markup, sonst baut patchSvg jeden radierten Strich bei jedem Neuzeichnen neu auf.
  // In geteilter Ansicht doppelt vorhanden, aber mit identischem Inhalt – harmlos
  const id = 'cut-' + String(a.id).replace(/[^\w-]/g, '');
  return `<mask id="${id}" maskUnits="userSpaceOnUse" ${box}><rect ${box} fill="#fff"/>${cutPaths(a.cut)}</mask><g mask="url(#${id})">${inkSvgPlain(a)}</g>`;
}

function inkSvgPlain(a) {
  const pts = a.points;
  const op = a.opacity ?? 1;
  const o = op < 1 ? ` opacity="${num(op)}"` : '';
  const poly = (q) => q.map(([x, y], i) => (i ? 'L' : 'M') + n2(x) + ' ' + n2(y)).join('') + 'Z';
  const fill = a.fill ? `<path d="${poly(pts)}" fill="${attr(a.fill)}" opacity="${num(fillAlpha(a))}"/>` : '';
  if (!a.width) return fill; // reine Füllfläche
  if (a.pressure && !a.hl && !a.straight) return fill + `<path d="${inkPolys(pts, a.width).map(poly).join('')}" fill="${attr(a.color)}"${o}/>`;
  let d;
  if (pts.length === 1) d = `M${n2(pts[0][0])} ${n2(pts[0][1])}h0.01`;
  else if (a.straight) d = pts.map(([x, y], i) => (i ? 'L' : 'M') + n2(x) + ' ' + n2(y)).join('') + (a.closed ? 'Z' : '');
  else {
    d = `M${n2(pts[0][0])} ${n2(pts[0][1])}`;
    for (let i = 1; i < pts.length - 1; i++) {
      d += `Q${n2(pts[i][0])} ${n2(pts[i][1])} ${n2((pts[i][0] + pts[i + 1][0]) / 2)} ${n2((pts[i][1] + pts[i + 1][1]) / 2)}`;
    }
    const l = pts[pts.length - 1];
    d += `L${n2(l[0])} ${n2(l[1])}`;
  }
  return fill + `<path d="${d}" fill="none" stroke="${attr(a.color)}" stroke-width="${num(a.width)}" stroke-linecap="${a.hl ? 'square' : 'round'}" stroke-linejoin="round"${o}/>`;
}

/** Pfeilspitze: Ende der Linie verkürzen + Dreieck (gleich wie Canvas & PDF) */
export function arrowGeom(a) {
  const head = a.arrow ? Math.max(8, a.width * 4) : 0;
  const ang = Math.atan2(a.y2 - a.y1, a.x2 - a.x1);
  const ex = a.x2 - Math.cos(ang) * head * 0.6, ey = a.y2 - Math.sin(ang) * head * 0.6;
  const tri = head ? [[a.x2, a.y2], [a.x2 - head * Math.cos(ang - 0.45), a.y2 - head * Math.sin(ang - 0.45)], [a.x2 - head * Math.cos(ang + 0.45), a.y2 - head * Math.sin(ang + 0.45)]] : null;
  return { ex, ey, tri };
}

/** Formen, die als Vektor dargestellt werden (Bildschirm-SVG & PDF) */
export const isVector = (a) => a.type === 'ink' || ((a.type === 'line' && !a.measure) || a.type === 'rect' || a.type === 'ellipse');

const svgCache = new WeakMap();
/** Anmerkung als SVG-Markup (nur für isVector). Radierte Striche behalten je eine eigene, kleine Maske:
 *  gemeinsame Masken je Radierzug machten jedes Radierbild so teuer wie die ganze Spur (gemessen bis 500 ms) */
/** Mindestbreite (pt) für Striche bei diesem Maßstab: weit herausgezoomt wären dünne sonst unsichtbar. In Stufen, damit
 *  nicht jede kleine Zoomänderung alle Striche neu aufbaut */
export const minWidth = (scale) => (scale < 0.5 ? 0.6 * 2 ** (Math.ceil(-2 * Math.log2(scale)) / 2) : 0);
export const widen = (a, min) => (a.width && a.width < min ? { ...a, width: min } : a);

export function annotSvg(o, min = 0) {
  const a = widen(o, min);
  if (a.type === 'ink') {
    // unveränderte Striche nicht neu berechnen: bei Tausenden auf einer (endlosen) Seite sonst 0,4 s je Neuzeichnen
    const p = a.points, n = p?.length || 0, c = a.cut, at = (i) => (n ? p[i][0] + ',' + p[i][1] : '');
    const key = [a.id, a.color, a.width, a.opacity, a.fill, a.fillOp, a.hl, a.pressure, a.straight, a.closed, n, at(0), at(n >> 1), at(Math.max(0, n - 1))].join('|');
    const old = svgCache.get(o);
    if (old && old.key === key && old.p === p && old.c === c && old.cn === (c?.length || 0)) return old.svg;
    const svg = inkSvg(a);
    svgCache.set(o, { key, p, c, cn: c?.length || 0, svg });
    return svg;
  }
  const op = a.opacity ?? 1;
  const alpha = op < 1 ? ` opacity="${num(op)}"` : '';
  const st = `stroke="${attr(a.color)}" stroke-width="${num(a.width)}"`;
  if (a.type === 'line') {
    const { ex, ey, tri } = arrowGeom(a);
    const dash = a.dash ? ` stroke-dasharray="${num(a.width * 3)} ${num(a.width * 2)}"` : '';
    let s = `<path d="M${n2(a.x1)} ${n2(a.y1)}L${n2(ex)} ${n2(ey)}" fill="none" ${st} stroke-linecap="round"${dash}/>`;
    if (tri) s += `<path d="M${tri.map(([x, y]) => n2(x) + ' ' + n2(y)).join('L')}Z" fill="${attr(a.color)}"/>`;
    return `<g${alpha}>${s}</g>`;
  }
  const x = Math.min(a.x, a.x + a.w), y = Math.min(a.y, a.y + a.h), w = Math.abs(a.w), hh = Math.abs(a.h);
  const shape = (extra) => (a.type === 'rect'
    ? `<rect x="${n2(x)}" y="${n2(y)}" width="${n2(w)}" height="${n2(hh)}" ${extra}/>`
    : `<ellipse cx="${n2(x + w / 2)}" cy="${n2(y + hh / 2)}" rx="${n2(w / 2)}" ry="${n2(hh / 2)}" ${extra}/>`);
  const fill = a.fill ? shape(`fill="${attr(a.fill)}" opacity="${num(fillAlpha(a))}"`) : '';
  return fill + shape(`fill="none" ${st}${alpha}`);
}

function drawInk(ctx, a) {
  if (a.cut?.length) return drawInkCut(ctx, a);
  drawInkPlain(ctx, a);
}

/** Strich mit Radier-Maske: auf eine kleine Hilfsfläche (nur um den Strich) zeichnen, Spur ausstanzen, übernehmen */
function drawInkCut(ctx, a) {
  const T = ctx.getTransform(), b = bbox(a), m = (a.width || 0) + 2;
  const cs = [[b.x - m, b.y - m], [b.x + b.w + m, b.y - m], [b.x - m, b.y + b.h + m], [b.x + b.w + m, b.y + b.h + m]].map(([x, y]) => [T.a * x + T.c * y + T.e, T.b * x + T.d * y + T.f]);
  const x0 = Math.floor(Math.max(0, Math.min(...cs.map((c) => c[0])))), y0 = Math.floor(Math.max(0, Math.min(...cs.map((c) => c[1]))));
  const x1 = Math.ceil(Math.min(ctx.canvas.width, Math.max(...cs.map((c) => c[0])))), y1 = Math.ceil(Math.min(ctx.canvas.height, Math.max(...cs.map((c) => c[1]))));
  if (x1 <= x0 || y1 <= y0) return;
  // EINE wiederverwendete Hilfsfläche: je Strich eine neue kostete die Grafik bei 480 radierten Strichen
  // (Seitenvorschau nach jedem Strich) so viel, dass Schreiben danach sekundenlang ruckelte
  const w = x1 - x0, h = y1 - y0;
  const off = (cutCanvas ||= document.createElement('canvas'));
  if (off.width < w || off.height < h) { off.width = Math.max(off.width, w); off.height = Math.max(off.height, h); }
  const o = off.getContext('2d');
  o.setTransform(1, 0, 0, 1, 0, 0);
  o.globalCompositeOperation = 'source-over';
  o.globalAlpha = 1;
  o.clearRect(0, 0, w, h);
  o.setTransform(T.a, T.b, T.c, T.d, T.e - x0, T.f - y0);
  drawInkPlain(o, a);
  o.globalCompositeOperation = 'destination-out';
  o.globalAlpha = 1;
  o.strokeStyle = '#000';
  o.lineCap = o.lineJoin = 'round';
  for (const c of a.cut) {
    o.lineWidth = 2 * c.r;
    o.beginPath();
    c.pts.forEach(([x, y], i) => (i ? o.lineTo(x, y) : o.moveTo(x, y)));
    if (c.pts.length === 1) o.lineTo(c.pts[0][0] + 0.01, c.pts[0][1]);
    o.stroke();
  }
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.drawImage(off, 0, 0, w, h, x0, y0, w, h);
  ctx.restore();
}
let cutCanvas = null;

function drawInkPlain(ctx, a) {
  ctx.strokeStyle = a.color;
  ctx.lineCap = a.hl ? 'butt' : 'round';
  ctx.lineJoin = 'round';
  ctx.globalAlpha = a.opacity ?? 1;
  const pts = a.points;
  const trace = (poly) => { poly.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); };
  if (a.fill) {
    ctx.fillStyle = a.fill;
    ctx.globalAlpha = fillAlpha(a);
    ctx.beginPath();
    trace(pts);
    ctx.fill();
    ctx.globalAlpha = a.opacity ?? 1;
  }
  if (!a.width) {
    // reine Füllfläche
  } else if (a.pressure && !a.hl && !a.straight) {
    ctx.fillStyle = a.color;
    ctx.beginPath();
    inkPolys(pts, a.width).forEach(trace);
    ctx.fill('nonzero');
  } else {
    ctx.lineWidth = a.width;
    if (a.hl) ctx.lineCap = 'square';
    if (a.straight) {
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      if (a.closed) ctx.closePath();
    } else strokePath(ctx, pts);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/** Länge in pt → Anzeige (mm/cm/m), mit Maßstab 1:scale */
export function formatLength(pt, scale = 1) {
  const mm = (pt * 25.4) / 72 * scale;
  if (mm >= 1000) return (mm / 1000).toLocaleString(document.documentElement.lang || 'de', { maximumFractionDigits: 2 }) + ' m';
  if (mm >= 10) return (mm / 10).toLocaleString(document.documentElement.lang || 'de', { maximumFractionDigits: 1 }) + ' cm';
  return mm.toLocaleString(document.documentElement.lang || 'de', { maximumFractionDigits: 1 }) + ' mm';
}

function drawMeasure(ctx, a) {
  const { x1, y1, x2, y2 } = a;
  const ang = Math.atan2(y2 - y1, x2 - x1);
  const nx = -Math.sin(ang), ny = Math.cos(ang);
  const t = Math.max(5, a.width * 4), head = Math.max(6, a.width * 4);
  ctx.strokeStyle = ctx.fillStyle = a.color;
  ctx.lineWidth = a.width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
  for (const [x, y] of [[x1, y1], [x2, y2]]) { ctx.moveTo(x + nx * t, y + ny * t); ctx.lineTo(x - nx * t, y - ny * t); }
  ctx.stroke();
  arrowHead(ctx, x2, y2, x1, y1, head);
  arrowHead(ctx, x1, y1, x2, y2, head);
  const label = formatLength(Math.hypot(x2 - x1, y2 - y1), a.scale || 1);
  const fs = Math.max(8, a.width * 3 + 7);
  ctx.save();
  ctx.translate((x1 + x2) / 2, (y1 + y2) / 2);
  let r = ang;
  if (r > Math.PI / 2 || r < -Math.PI / 2) r += Math.PI; // Text nie kopfüber
  ctx.rotate(r);
  ctx.font = `600 ${fs}px "Segoe UI", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  const w = ctx.measureText(label).width;
  ctx.fillStyle = 'rgba(255,255,255,.85)';
  ctx.fillRect(-w / 2 - 2, -fs - 3, w + 4, fs + 1);
  ctx.fillStyle = a.color;
  ctx.fillText(label, 0, -3);
  ctx.restore();
}

/** Text-Markierung (Hervorheben/Unterstreichen/Durchstreichen) */
function drawMarkup(ctx, a) {
  ctx.fillStyle = a.color;
  ctx.globalAlpha = a.opacity ?? 1;
  for (const r of a.rects) {
    if (a.style === 'highlight') ctx.fillRect(r.x, r.y, r.w, r.h);
    else {
      const th = Math.max(0.8, r.h * 0.08);
      const y = a.style === 'underline' ? r.y + r.h - th : r.y + r.h * 0.55 - th / 2;
      ctx.fillRect(r.x, y, r.w, th);
    }
  }
  ctx.globalAlpha = 1;
}

/** Frei positionierte Beschriftung (Wasserzeichen, Kopf-/Fußzeile, Seitenzahl) */
function drawLabel(ctx, a) {
  ctx.save();
  ctx.globalAlpha = a.opacity ?? 1;
  ctx.fillStyle = a.color;
  ctx.font = `${a.bold ? 700 : 400} ${a.size}px ${a.font || '"Segoe UI", sans-serif'}`;
  ctx.textBaseline = 'middle';
  ctx.translate(a.x + a.w / 2, a.y + a.h / 2);
  if (a.angle) ctx.rotate((a.angle * Math.PI) / 180);
  const align = a.align || 'center';
  ctx.textAlign = align;
  const ax = align === 'left' ? -a.w / 2 : align === 'right' ? a.w / 2 : 0;
  ctx.fillText(a.text, ax, 0);
  ctx.restore();
}

export function measureLabel(a) {
  const c = document.createElement('canvas').getContext('2d');
  c.font = `${a.bold ? 700 : 400} ${a.size}px ${a.font || '"Segoe UI", sans-serif'}`;
  return c.measureText(a.text).width;
}

function arrowHead(ctx, x1, y1, x2, y2, size) {
  const ang = Math.atan2(y2 - y1, x2 - x1);
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - size * Math.cos(ang - 0.45), y2 - size * Math.sin(ang - 0.45));
  ctx.lineTo(x2 - size * Math.cos(ang + 0.45), y2 - size * Math.sin(ang + 0.45));
  ctx.closePath();
  ctx.fill();
}

const EMOJI_FONT = '"Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';

export function drawStamp(ctx, a) {
  ctx.save();
  if (a.plain) { // Emoji-Stempel: ohne Rahmen, in Originalfarben
    const fs = a.h * 0.85;
    ctx.globalAlpha = a.opacity ?? 1;
    ctx.font = `${fs}px ${EMOJI_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(a.text, a.x + a.w / 2, a.y + a.h / 2 + fs * 0.05);
    ctx.restore();
    return;
  }
  ctx.strokeStyle = a.color;
  ctx.fillStyle = a.color;
  ctx.globalAlpha = a.opacity ?? 0.9;
  const r = Math.min(8, a.h / 4);
  ctx.lineWidth = Math.max(1.5, a.h / 14);
  ctx.beginPath();
  ctx.roundRect(a.x, a.y, a.w, a.h, r);
  ctx.stroke();
  const fs = a.h * 0.55;
  ctx.font = `700 ${fs}px "Segoe UI", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(a.text, a.x + a.w / 2, a.y + a.h / 2 + fs * 0.04, a.w - 6);
  ctx.restore();
}

export function measureStamp(text, height = 28, plain = false) {
  const c = document.createElement('canvas').getContext('2d');
  if (plain) { c.font = `${height * 0.85}px ${EMOJI_FONT}`; return Math.max(height, c.measureText(text).width + height * 0.1); }
  c.font = `700 ${height * 0.55}px "Segoe UI", sans-serif`;
  return Math.max(height, c.measureText(text).width + height * 0.8);
}

export function drawAnnot(ctx, a, doc, onAsync) {
  switch (a.type) {
    case 'ink': drawInk(ctx, a); break;
    case 'line': {
      if (a.measure) { ctx.globalAlpha = a.opacity ?? 1; drawMeasure(ctx, a); ctx.globalAlpha = 1; break; }
      ctx.strokeStyle = a.color;
      ctx.fillStyle = a.color;
      ctx.lineWidth = a.width;
      ctx.lineCap = 'round';
      ctx.globalAlpha = a.opacity ?? 1;
      if (a.dash) ctx.setLineDash([a.width * 3, a.width * 2]);
      const head = a.arrow ? Math.max(8, a.width * 4) : 0;
      let ex = a.x2, ey = a.y2;
      if (head) {
        const ang = Math.atan2(a.y2 - a.y1, a.x2 - a.x1);
        ex -= Math.cos(ang) * head * 0.6;
        ey -= Math.sin(ang) * head * 0.6;
      }
      ctx.beginPath();
      ctx.moveTo(a.x1, a.y1);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      ctx.setLineDash([]);
      if (head) arrowHead(ctx, a.x1, a.y1, a.x2, a.y2, head);
      ctx.globalAlpha = 1;
      break;
    }
    case 'rect':
    case 'ellipse': {
      ctx.lineWidth = a.width;
      ctx.strokeStyle = a.color;
      ctx.globalAlpha = a.opacity ?? 1;
      ctx.beginPath();
      if (a.type === 'rect') ctx.rect(a.x, a.y, a.w, a.h);
      else ctx.ellipse(a.x + a.w / 2, a.y + a.h / 2, Math.abs(a.w / 2), Math.abs(a.h / 2), 0, 0, Math.PI * 2);
      if (a.fill) {
        ctx.fillStyle = a.fill;
        ctx.globalAlpha = fillAlpha(a);
        ctx.fill();
        ctx.globalAlpha = a.opacity ?? 1;
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
      break;
    }
    case 'stamp': drawStamp(ctx, a); break;
    case 'markup': drawMarkup(ctx, a); break;
    case 'label': drawLabel(ctx, a); break;
    case 'image': {
      const img = getImage(doc, a.asset, onAsync);
      if (img) {
        const c = a.crop, W = img.naturalWidth, H = img.naturalHeight; // zugeschnitten: nur den Ausschnitt zeichnen
        if (c) ctx.drawImage(img, c.x * W, c.y * H, c.w * W, c.h * H, a.x, a.y, a.w, a.h);
        else ctx.drawImage(img, a.x, a.y, a.w, a.h);
      }
      else {
        ctx.fillStyle = '#eee';
        ctx.fillRect(a.x, a.y, a.w, a.h);
      }
      break;
    }
  }
}

/** Liegt auf der Textmarker-Ebene (multiplizierend)? */
export const isHl = (a) => (a.type === 'ink' && a.hl) || (a.type === 'markup' && a.style === 'highlight');

/** Was liegt über was? Überall gleich (Bildschirm, PDF, Druck, Vorschau): Textmarker < Bilder, Stempel … < Text, Notizen <
 *  Striche und Formen. Innerhalb einer Ebene zählt die Reihenfolge der Anmerkungen */
export const layerOf = (a) => (isHl(a) ? 0 : isVector(a) ? 3 : a.type === 'text' || a.type === 'note' ? 2 : 1);

/** Stapel von unten nach oben, jeder mit den Ebenen aus layerOf. Mehr als einer wird es erst durch „In den Vordergrund/
 *  Hintergrund“ (restack vergibt a.z). Ohne z gehört eine Anmerkung zum obersten Stapel davor: Neues liegt so immer oben */
export function stacks(annots) {
  if (!annots.some((a) => a.z)) return [annots];
  const by = new Map();
  let top = 0;
  for (const a of annots) {
    const z = a.z ?? top;
    top = Math.max(top, z);
    if (by.has(z)) by.get(z).push(a); else by.set(z, [a]);
  }
  return [...by.keys()].sort((a, b) => a - b).map((z) => by.get(z));
}

/** Neues an seinem Stapel festmachen, sonst rutschte es nach unten, sobald das vorgeholte Bild darunter gelöscht wird */
export function pinStacks(annots) {
  if (!annots.some((a) => a.z)) return;
  let top = 0;
  for (const a of annots) top = Math.max(top, (a.z ??= top));
}

/** Anmerkungen, wie sie übereinanderliegen: unten zuerst */
export const inOrder = (annots) => stacks(annots).flatMap((g) => [...g].sort((a, b) => layerOf(a) - layerOf(b)));

/** Oberste zuerst, ohne was an dieser Stelle (oder auf dem Weg von x0, y0 dorthin) unter einem Bild versteckt liegt */
export function seenAt(annots, x, y, x0 = x, y0 = y) {
  const all = inOrder(annots).reverse(), i = all.findIndex((a) => a.type === 'image' && segInBox(x0, y0, x, y, bbox(a)));
  return i < 0 ? all : all.slice(0, i + 1);
}

function segInBox(x0, y0, x1, y1, b) {
  let from = 0, to = 1;
  for (const [p, d, lo, hi] of [[x0, x1 - x0, b.x, b.x + b.w], [y0, y1 - y0, b.y, b.y + b.h]]) {
    if (!d) { if (p < lo || p > hi) return false; continue; }
    const s = (lo - p) / d, t = (hi - p) / d;
    from = Math.max(from, Math.min(s, t)); to = Math.min(to, Math.max(s, t));
  }
  return from <= to;
}

/** Ausgewählte (ids) ganz nach vorn oder hinten, auch zwischen Bild, Text und Strich. So wenige Stapel wie möglich */
export function restack(annots, ids, front) {
  const all = inOrder(annots), sel = all.filter((a) => ids.has(a.id)), rest = all.filter((a) => !ids.has(a.id));
  const out = front ? [...rest, ...sel] : [...sel, ...rest];
  let z = 0, last = 0;
  for (const a of out) { const l = layerOf(a); if (l < last) z++; last = l; a.z = z; }
  if (!z) for (const a of out) delete a.z;
  return out;
}

/** Kopien und von anderen Seiten Gezogenes zuoberst einfügen, untereinander wie gehabt */
export function putOnTop(annots, items) {
  const top = annots.reduce((m, a) => Math.max(m, a.z || 0), 0);
  stacks(items).forEach((g, i) => { for (const a of g) if (top + i) a.z = top + i; else delete a.z; });
  return [...annots, ...items];
}

/** Zeichnet alle Canvas-Anmerkungen einer Seite (Textmarker separat) */
export function drawPageAnnots(inkCtx, hlCtx, page, doc, opts = {}) {
  for (const a of page.annots) {
    if (opts.skip?.has(a.id)) continue;
    if (a.type === 'text' || a.type === 'note') continue;
    if (isHl(a)) {
      if (hlCtx) drawAnnot(hlCtx, widen(a, opts.min), doc, opts.onAsync);
    } else drawAnnot(inkCtx, widen(a, opts.min), doc, opts.onAsync);
  }
}

/* ---------- Geometrie ---------- */
export function bbox(a) {
  switch (a.type) {
    case 'ink': {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const [x, y] of a.points) {
        if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y;
      }
      const m = a.width / 2;
      return { x: x0 - m, y: y0 - m, w: x1 - x0 + 2 * m, h: y1 - y0 + 2 * m };
    }
    case 'line': {
      const m = a.width / 2 + (a.arrow ? a.width * 2 : 0);
      return { x: Math.min(a.x1, a.x2) - m, y: Math.min(a.y1, a.y2) - m, w: Math.abs(a.x2 - a.x1) + 2 * m, h: Math.abs(a.y2 - a.y1) + 2 * m };
    }
    case 'note': return { x: a.x, y: a.y, w: 22, h: 22 };
    case 'markup': return unionBox(a.rects);
    case 'label': {
      if (!a.angle) return { x: a.x, y: a.y, w: a.w, h: a.h };
      const r = (a.angle * Math.PI) / 180, c = Math.abs(Math.cos(r)), s = Math.abs(Math.sin(r));
      const w = a.w * c + a.h * s, hh = a.w * s + a.h * c;
      return { x: a.x + a.w / 2 - w / 2, y: a.y + a.h / 2 - hh / 2, w, h: hh };
    }
    default: return { x: Math.min(a.x, a.x + a.w), y: Math.min(a.y, a.y + a.h), w: Math.abs(a.w), h: Math.abs(a.h ?? 20) };
  }
}

export function unionBox(boxes) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const b of boxes) {
    x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y);
    x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

function segDist(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1;
  const l = dx * dx + dy * dy;
  let t = l ? ((px - x1) * dx + (py - y1) * dy) / l : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export function pointInPoly(x, y, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function hitTest(a, x, y, tol = 4) {
  if (a.type === 'ink') {
    const r = a.width / 2 + tol;
    const b = bbox(a);
    if (x < b.x - tol || y < b.y - tol || x > b.x + b.w + tol || y > b.y + b.h + tol) return false;
    const p = a.points;
    if (a.fill && pointInPoly(x, y, p)) return true;
    if (p.length === 1) return Math.hypot(x - p[0][0], y - p[0][1]) <= r;
    for (let i = 1; i < p.length; i++) if (segDist(x, y, p[i - 1][0], p[i - 1][1], p[i][0], p[i][1]) <= r) return true;
    return false;
  }
  if (a.type === 'line') return segDist(x, y, a.x1, a.y1, a.x2, a.y2) <= a.width / 2 + (a.measure ? 6 : 0) + tol;
  if (a.type === 'markup') return a.rects.some((r) => x >= r.x - tol && x <= r.x + r.w + tol && y >= r.y - tol && y <= r.y + r.h + tol);
  if ((a.type === 'rect' || a.type === 'ellipse') && !a.fill) {
    const b = bbox(a), m = a.width / 2 + tol;
    const inOuter = x >= b.x - m && x <= b.x + b.w + m && y >= b.y - m && y <= b.y + b.h + m;
    if (!inOuter) return false;
    if (a.type === 'rect') return !(x > b.x + m && x < b.x + b.w - m && y > b.y + m && y < b.y + b.h - m);
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2, rx = b.w / 2, ry = b.h / 2;
    const d = Math.hypot((x - cx) / Math.max(rx, 1), (y - cy) / Math.max(ry, 1));
    return Math.abs(d - 1) * Math.min(rx, ry) <= m;
  }
  const b = bbox(a);
  return x >= b.x - tol && x <= b.x + b.w + tol && y >= b.y - tol && y <= b.y + b.h + tol;
}

export function boxIntersects(a, r) {
  const b = bbox(a);
  return b.x < r.x + r.w && b.x + b.w > r.x && b.y < r.y + r.h && b.y + b.h > r.y;
}

/** Bildet eine Anmerkung linear von Box "from" auf Box "to" ab (Verschieben/Skalieren). */
export function transformAnnot(a, from, to) {
  const sx = from.w ? to.w / from.w : 1, sy = from.h ? to.h / from.h : 1;
  const fx = (x) => to.x + (x - from.x) * sx;
  const fy = (y) => to.y + (y - from.y) * sy;
  switch (a.type) {
    case 'ink':
      a.points = a.points.map(([x, y, p]) => [fx(x), fy(y), p]);
      if (a.width && (sx !== 1 || sy !== 1)) a.width = Math.max(0.3, a.width * Math.sqrt(Math.abs(sx * sy)));
      // verschobene Striche bilden eine eigene Maskengruppe (ihre Spur passt nicht mehr zu den Nachbarn)
      if (a.cut) a.cut = a.cut.map((c) => ({ r: c.r * Math.sqrt(Math.abs(sx * sy)), e: c.e && c.e.split('*')[0] + '*' + a.id, pts: c.pts.map(([x, y]) => [fx(x), fy(y)]) }));
      break;
    case 'line':
      a.x1 = fx(a.x1); a.y1 = fy(a.y1); a.x2 = fx(a.x2); a.y2 = fy(a.y2);
      break;
    case 'note':
      a.x = fx(a.x); a.y = fy(a.y);
      break;
    case 'markup':
      a.rects = a.rects.map((r) => ({ x: fx(r.x), y: fy(r.y), w: r.w * sx, h: r.h * sy }));
      break;
    case 'label':
      if (a.angle) { // nur verschieben/skalieren um die Mitte
        const cx = fx(a.x + a.w / 2), cy = fy(a.y + a.h / 2), k = Math.sqrt(Math.abs(sx * sy));
        a.w *= k; a.h *= k; a.size *= k; a.x = cx - a.w / 2; a.y = cy - a.h / 2;
      } else { a.size *= sy; a.x = fx(a.x); a.y = fy(a.y); a.w *= sx; a.h *= sy; }
      break;
    case 'text':
      a.x = fx(a.x); a.y = fy(a.y);
      if (sx !== 1) { a.w = Math.max(30, a.w * sx); delete a.auto; } // von Hand skaliert: feste Breite
      break;
    default:
      a.x = fx(a.x); a.y = fy(a.y); a.w *= sx; a.h *= sy;
  }
}

/** Dreht Anmerkungs-Koordinaten mit der Seite um 90° im Uhrzeigersinn. oldH = alte Seitenhöhe */
export function rotateAnnot90(a, oldH) {
  delete a.split; // gedrehte Seite passt nicht mehr an die Nachbarseite
  const rp = (x, y) => [oldH - y, x];
  switch (a.type) {
    case 'ink':
      a.points = a.points.map(([x, y, p]) => [...rp(x, y), p]);
      if (a.cut) a.cut = a.cut.map((c) => ({ r: c.r, e: c.e, pts: c.pts.map(([x, y]) => rp(x, y)) }));
      break;
    case 'line': [a.x1, a.y1] = rp(a.x1, a.y1); [a.x2, a.y2] = rp(a.x2, a.y2); break;
    case 'markup':
      a.rects = a.rects.map((r) => { const [cx, cy] = rp(r.x + r.w / 2, r.y + r.h / 2); return { x: cx - r.h / 2, y: cy - r.w / 2, w: r.h, h: r.w }; });
      break;
    case 'label': {
      const [cx, cy] = rp(a.x + a.w / 2, a.y + a.h / 2);
      a.x = cx - a.w / 2; a.y = cy - a.h / 2; a.angle = ((a.angle || 0) + 90) % 360;
      break;
    }
    default: {
      const b = bbox(a);
      const [cx, cy] = rp(b.x + b.w / 2, b.y + b.h / 2);
      a.x = cx - b.w / 2; a.y = cy - b.h / 2;
      if (a.type === 'image' || a.type === 'rect' || a.type === 'ellipse') { const t = a.w; a.w = a.h; a.h = t; a.x = cx - a.w / 2; a.y = cy - a.h / 2; }
    }
  }
}

/** Teilradierer entlang der Radierer-Strecke (x0,y0)→(x,y) mit Radius r.
 *  null = Strich nicht berührt. Sonst die übrigen Teile: Nur Punkte, deren Strichbreite ganz unter dem
 *  Radierer liegt, fallen weg; den Rest schneidet die Radier-Maske (a.cut) exakt und glatt ab. */
const boxCache = new WeakMap(); // Umriss je Punktliste (Listen werden beim Radieren ersetzt, nie verändert)
export function eraseInkPart(a, x0, y0, x, y, r, smooth = true) {
  const w = a.width || 0, R = r + w / 2;
  let bb = boxCache.get(a.points);
  if (!bb) boxCache.set(a.points, (bb = bbox(a)));
  if (Math.max(x0, x) < bb.x - R || Math.min(x0, x) > bb.x + bb.w + R || Math.max(y0, y) < bb.y - R || Math.min(y0, y) > bb.y + bb.h + R) return null;
  const near = (p) => segDist(p[0], p[1], x0, y0, x, y);
  // Abschnitte nahe am Radierer fein unterteilen, sonst zählen nur die wenigen Eckpunkte
  const step = Math.max(Math.min(r, w / 2 || r) / 2, 0.02);
  const pts = [];
  let touched = false;
  a.points.forEach((p, i) => {
    const q = a.points[i - 1];
    if (q && Math.min(segDist(x0, y0, q[0], q[1], p[0], p[1]), segDist(x, y, q[0], q[1], p[0], p[1])) <= R + Math.hypot(x - x0, y - y0)) {
      const n = Math.ceil(Math.hypot(p[0] - q[0], p[1] - q[1]) / step);
      for (let k = 1; k < n; k++) {
        const t = k / n, m = [+(q[0] + (p[0] - q[0]) * t).toFixed(2), +(q[1] + (p[1] - q[1]) * t).toFixed(2), +((q[2] ?? 0.5) + ((p[2] ?? 0.5) - (q[2] ?? 0.5)) * t).toFixed(2)];
        if (near(m) <= R) touched = true;
        pts.push(m);
      }
    }
    if (near(p) <= R) touched = true;
    pts.push(p);
  });
  if (!touched && !(a.fill && pointInPoly(x, y, a.points))) return null;
  const parts = [];
  let cur = [], removed = false;
  for (const p of pts) {
    // glatt: nur ganz Überdecktes weg, den Rand schneidet die Maske; sonst alles Berührte weg
    if (smooth ? near(p) + w / 2 <= r : near(p) <= R) { removed = true; if (cur.length) parts.push(cur); cur = []; }
    else cur.push(p);
  }
  if (cur.length) parts.push(cur);
  if (!removed) return smooth ? [a.points] : null; // nur berührt: Punkte bleiben wie sie sind, die Maske schneidet
  if (!smooth) return parts.filter((q) => q.length > 1);
  return a.fill ? (parts.length ? [a.points] : []) : parts; // Füllflächen nicht zerteilen, nur maskieren
}

/** Radier-Maske eines Strichs auf die Umgebung des Strichs kürzen (kleinere Dateien) */
export function trimCut(a) {
  if (!a.cut) return;
  const b = bbox(a), out = [], merged = [];
  // Spurstücke desselben Zugs, die aneinander anschließen, wieder zu einer Linie verbinden
  for (const c of a.cut) {
    const l = merged.at(-1), p = l?.pts.at(-1), q = c.pts[0];
    if (l && l.e === c.e && l.r === c.r && l.pts.length > 1 && c.pts.length > 1 && p[0] === q[0] && p[1] === q[1]) l.pts = [...l.pts, ...c.pts.slice(1)];
    else merged.push({ r: c.r, e: c.e, pts: c.pts });
  }
  for (const c of merged) {
    // nur Spurabschnitte behalten, die den Kasten des Strichs (plus Radius) berühren; getrennte Durchgänge
    // als eigene Stücke, sonst verbände eine gerade Linie Austritt und Wiedereintritt
    const m = c.r + 0.5, x0 = b.x - m, y0 = b.y - m, x1 = b.x + b.w + m, y1 = b.y + b.h + m;
    const hit = (p, q) => Math.max(p[0], q[0]) >= x0 && Math.min(p[0], q[0]) <= x1 && Math.max(p[1], q[1]) >= y0 && Math.min(p[1], q[1]) <= y1;
    const add = (pts) => out.push({ r: c.r, e: c.e, pts: simplify(pts, c.r * 0.02) }); // Kante weicht ≤ 2 % des Radius ab
    if (c.pts.length === 1) { if (hit(c.pts[0], c.pts[0])) add(c.pts); continue; }
    let run = [];
    for (let i = 1; i < c.pts.length; i++) {
      if (hit(c.pts[i - 1], c.pts[i])) { if (!run.length) run.push(c.pts[i - 1]); run.push(c.pts[i]); }
      else if (run.length) { add(run); run = []; }
    }
    if (run.length) add(run);
  }
  if (out.length) a.cut = out; else delete a.cut;
}

/** Noch sichtbare Teile eines radierten Strichs. Ganz verdeckte Striche → [] (fallen samt Maske weg), verdeckte
 *  Abschnitte werden herausgeschnitten. An jedem Schnitt bleiben verdeckte Abschnitte stehen (vorn 2, hinten 1),
 *  damit die geglättete Kurve im sichtbaren Teil exakt gleich bleibt – die Maske schneidet die Kante wie bisher */
export function bakeCut(a) {
  const P = a.points;
  if (!a.cut?.length || a.fill || !P?.length) return [P];
  const hw = (a.pressure ? pressureWidth(a.width, 1) / 2 : a.width / 2) * (a.hl ? Math.SQRT2 : 1) + 0.05; // Textmarker: eckige Enden
  const segs = [];
  for (const c of a.cut) for (let i = 0; i < c.pts.length; i++) segs.push([c.pts[i], c.pts[i + 1] || c.pts[i], c.r]);
  // ein Punkt der Tinte ist weg, wenn irgendein Radierzug ihn überdeckt; der Strichquerschnitt (Kreis mit Radius hw)
  // wird an Mitte und zwei Ringen geprüft – meist verschwindet ein Strich erst durch mehrere überlappende Züge
  const cov = (x, y) => segs.some(([p, q, R]) => segDist(x, y, p[0], p[1], q[0], q[1]) <= R);
  const ring = [[0, 0]];
  for (let k = 0; k < 16; k++) ring.push([Math.cos(k * Math.PI / 8) * hw, Math.sin(k * Math.PI / 8) * hw]);
  for (let k = 0; k < 8; k++) ring.push([Math.cos(k * Math.PI / 4 + 0.39) * hw / 2, Math.sin(k * Math.PI / 4 + 0.39) * hw / 2]);
  const gone = (x, y) => ring.every(([dx, dy]) => cov(x + dx, y + dy));
  const step = Math.max(hw / 3, 0.05);
  const dead = (p, q) => {
    const n = Math.min(5000, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / step));
    for (let k = 0; k <= n; k++) { const t = n ? k / n : 0; if (!gone(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t)) return false; }
    return true;
  };
  if (P.length === 1) return dead(P[0], P[0]) ? [] : [P];
  const D = P.slice(1).map((q, i) => dead(P[i], q));
  if (D.every(Boolean)) return [];
  if (a.pressure && !a.hl) return [P]; // Druckbreite hängt vom ganzen Strich ab: nur ganz oder gar nicht
  const keep = D.map((d, i) => !d || D[i + 1] === false || D[i + 2] === false || D[i - 1] === false);
  const parts = [];
  let s = -1;
  for (let i = 0; i <= keep.length; i++) {
    if (keep[i] && s < 0) s = i;
    else if (!keep[i] && s >= 0) { parts.push(P.slice(s, i + 1)); s = -1; }
  }
  return parts;
}

/** Radierte Striche aufräumen: Unsichtbares weg, Masken auf die Umgebung kürzen. only = nur diese IDs */
export function cleanCuts(list, newId, only = null) {
  const out = [];
  for (const a of list) {
    if (!a.cut || (only && !only.has(a.id))) { out.push(a); continue; }
    trimCut(a);
    if (!a.cut) { out.push(a); continue; }
    bakeCut(a).forEach((pts, i) => { const b = { ...a, id: i ? newId() : a.id, points: pts }; trimCut(b); out.push(b); });
  }
  return out;
}

/** Teilt eine Punktliste in Stücke, die höchstens size breit/hoch sind; Nachbarstücke teilen sich den Randpunkt */
export function chunkPoints(pts, size) {
  const out = [];
  let cur = [pts[0]], x0 = pts[0][0], x1 = x0, y0 = pts[0][1], y1 = y0;
  for (let i = 1; i < pts.length; i++) {
    const [x, y] = pts[i];
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    cur.push(pts[i]);
    if ((x1 - x0 > size || y1 - y0 > size) && i < pts.length - 1) { out.push(cur); cur = [pts[i]]; x0 = x1 = x; y0 = y1 = y; }
  }
  out.push(cur);
  return out;
}

/** Vereinfacht Punktliste (Ramer-Douglas-Peucker) für kleine Dateien und glatte Linien. */
export function simplify(pts, eps = 0.25) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop();
    let md = 0, mi = -1;
    for (let i = s + 1; i < e; i++) {
      const d = segDist(pts[i][0], pts[i][1], pts[s][0], pts[s][1], pts[e][0], pts[e][1]);
      if (d > md) { md = d; mi = i; }
    }
    if (md > eps) { keep[mi] = 1; stack.push([s, mi], [mi, e]); }
  }
  return pts.filter((_, i) => keep[i]);
}
