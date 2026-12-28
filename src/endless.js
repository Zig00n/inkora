// Endlose Seite (wie in OneNote): wächst mit dem Inhalt in alle Richtungen. Koordinaten bleiben dabei, wie sie sind –
// links und oberhalb des Anfangs werden sie negativ, p.x/p.y (≤ 0) ist die linke obere Ecke der Seite. Hier: Grenzen des
// Inhalts, Zuschnitt für Speichern/Export und das Aufteilen auf Papierseiten, ohne etwas zu zerschneiden.
import { bbox, inOrder, isVector, stacks } from './draw.js';
import { textMetrics } from './rasterize.js';

const EDGE = 28; // Rand um den Inhalt beim Speichern (≈ 1 cm), bei breitem Inhalt anteilig mehr
const MARGIN = 34; // Rand oben/unten auf aufgeteilten Seiten (≈ 12 mm auf dem Papier, egal wie stark verkleinert wird)
const GLUE = 28; // so weit überlappen sich Blätter, die nebeneinander gelegt werden (≈ 1 cm, zum Kleben)
const FOOT = 34; // Rand unten auf diesen Blättern, mit Platz für die Beschriftung
const READABLE = 0.85; // passt alles mindestens so groß auf ein Blatt, wird nicht nebeneinander verteilt
const NEAR = 0.95; // so weit darf beim Verteilen verkleinert werden, wenn das eine Spalte spart

/** Rechteck einer Anmerkung mit allem, was sichtbar ist: Druckstärke des Stifts, Text, der über sein Feld hinausragt */
export function visibleBox(a) {
  const b = bbox(a);
  if (a.type === 'text') {
    const m = textMetrics(a);
    return { x: b.x, y: b.y, w: Math.max(b.w, m.w), h: Math.max(b.h, m.h) };
  }
  const m = 1 + (a.type === 'ink' ? (a.width || 0) / 2 : 0);
  return { x: b.x - m, y: b.y - m, w: b.w + 2 * m, h: b.h + 2 * m };
}

/** Grenzen des Inhalts { l, t, r, b }, null ohne Inhalt. exact: Textfelder ausmessen (für Export), sonst schnell mit gespeicherter Größe */
export function contentBox(p, exact = false) {
  let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
  for (const a of p.annots) {
    const q = exact ? visibleBox(a) : bbox(a);
    if (q.x < l) l = q.x;
    if (q.y < t) t = q.y;
    if (q.x + q.w > r) r = q.x + q.w;
    if (q.y + q.h > b) b = q.y + q.h;
  }
  return l <= r && t <= b ? { l, t, r, b } : null;
}

/** Endlose Seite auf den Inhalt zugeschnitten, mindestens die Grundgröße. Zum Rand bleibt immer Abstand: bei breitem
 *  Inhalt anteilig, sonst wäre er auf dem Bildschirm (an die Fensterbreite angepasst) nicht mehr zu sehen */
export function fitBox(p) {
  const [bw, bh] = p.base, c = contentBox(p, true);
  if (!c) return { x: 0, y: 0, w: bw, h: bh };
  const e = Math.max(EDGE, 0.045 * (c.r - c.l)), near = 0.6 * e;
  const x = c.l < near ? Math.min(0, Math.floor(c.l - e)) : 0, y = c.t < near ? Math.min(0, Math.floor(c.t - e)) : 0;
  const r = c.r > bw - near ? Math.max(bw, Math.ceil(c.r + e)) : bw, b = c.b > bh - near ? Math.max(bh, Math.ceil(c.b + e)) : bh;
  return { x, y, w: r - x, h: b - y };
}

/** Anmerkung verschieben (Kopie). Radierspuren wandern mit und behalten ihre Gruppe */
export function shiftAnnot(a, dx, dy) {
  if (!dx && !dy) return a;
  const X = (n) => Math.round((n + dx) * 1000) / 1000, Y = (n) => Math.round((n + dy) * 1000) / 1000;
  if (a.type === 'ink') return { ...a, points: a.points.map(([x, y, ...q]) => [X(x), Y(y), ...q]), ...(a.cut ? { cut: a.cut.map((c) => ({ ...c, pts: c.pts.map(([x, y]) => [X(x), Y(y)]) })) } : {}) };
  if (a.type === 'line') return { ...a, x1: X(a.x1), y1: Y(a.y1), x2: X(a.x2), y2: Y(a.y2) };
  if (a.type === 'markup') return { ...a, rects: a.rects.map((r) => ({ ...r, x: X(r.x), y: Y(r.y) })) };
  return { ...a, x: X(a.x), y: Y(a.y) };
}

/** So wird eine endlose Seite gespeichert und exportiert: zugeschnitten und so verschoben, dass sie bei (0, 0) beginnt
 *  wie jede andere Seite. fit = wo diese Ecke vorher lag (für den Hintergrund und zum Zurückrechnen beim Öffnen) */
export function fittedPage(p) {
  if (!p.grow || p.fit) return p;
  const { x, y, w, h } = fitBox(p);
  return { ...p, x: 0, y: 0, w, h, fit: [x, y], annots: x || y ? p.annots.map((a) => shiftAnnot(a, -x, -y)) : p.annots };
}

/** Ausschnitt fürs Vorschaubild: von sehr hohen endlosen Seiten nur der Anfang, die ganze wäre ein unlesbarer Strich */
export function thumbBox(doc, p) {
  if (!p.grow) return { ...doc.pageSize(p), clip: null };
  const b = fitBox(p), more = b.h > b.w * 1.8;
  if (more) b.h = b.w * 1.8;
  return { w: b.w, h: b.h, clip: b, more };
}

/** Bereiche [von, bis, Art], die nicht zerschnitten werden sollen. Text zählt zeilenweise, damit lange Felder umbrechen können */
function spans(annots) {
  const out = [];
  for (const a of annots) {
    const b = visibleBox(a);
    if (a.type === 'text') for (const [t, e] of textMetrics(a).lines) out.push([a.y + t, a.y + e, 'text']);
    else out.push([b.y, b.y + b.h, ['line', 'rect', 'ellipse'].includes(a.type) ? 'shape' : a.type]);
  }
  return out;
}

/** Wo in einem Textfeld etwas steht: zeilenweise bis zum Zeilenende. Mit Hintergrund, Rahmen, Tabelle oder Bild das ganze Feld */
function textParts(a, b) {
  const { lines } = textMetrics(a);
  if (a.bg || a.border || !lines.length || /<(table|img|hr|pre|blockquote)/i.test(a.html || '')) return [b];
  return lines.map(([t, e, r]) => ({ x: b.x, y: a.y + t, w: r + 3, h: e - t }));
}

/** Dasselbe von links nach rechts. Handschrift zählt wortweise (Striche, die dicht nebeneinander stehen), Textfelder ganz */
function columnSpans(annots) {
  const out = [], ink = [];
  for (const a of annots) {
    const b = visibleBox(a);
    if (a.type === 'ink') ink.push(b);
    else if (a.type === 'text') out.push([b.x, Math.max(b.x + 1, ...textParts(a, b).map((q) => q.x + q.w)), 'text']);
    else out.push([b.x, b.x + b.w, ['line', 'rect', 'ellipse'].includes(a.type) ? 'shape' : a.type]);
  }
  let open = [];
  for (const b of ink.sort((p, q) => p.x - q.x)) {
    open = open.filter((w) => w.r + 12 >= b.x);
    const word = open.find((w) => b.x - w.r < 0.35 * Math.min(34, Math.max(w.h, b.h)) && Math.min(w.y + w.h, b.y + b.h) - Math.max(w.y, b.y) > 0.25 * Math.min(w.h, b.h));
    if (!word) { const w = { x: b.x, r: b.x + b.w, y: b.y, h: b.h }; open.push(w); out.push(w); continue; }
    const y = Math.min(word.y, b.y);
    word.h = Math.max(word.y + word.h, b.y + b.h) - y; word.y = y; word.r = Math.max(word.r, b.x + b.w);
  }
  return out.map((w) => (Array.isArray(w) ? w : [w.x, w.r, 'ink']));
}

/** Schnittstellen zwischen 0 und total, höchstens max(ob erstes Stück) auseinander. Bevorzugt Lücken im Inhalt, möglichst weit hinten.
 *  Durch lange Linien und große Rahmen darf es gehen, sonst bliebe das halbe Blatt leer – die laufen auf dem nächsten weiter.
 *  strip: so weit reicht jedes Stück noch über den Schnitt – möglichst auch dort nichts, sonst stehen am Rand Reste des Nachbarn.
 *  Ragen zwischen zwei Zeilen Handschrift nur einzelne Ober- und Unterlängen herein, ist das auch gut: sheetsFor lässt sie ganz. */
export function findCuts(list, total, max, strip = 0) {
  const cuts = [0];
  let pos = 0;
  while (total - pos > max(cuts.length === 1) + 0.5) {
    const m = max(cuts.length === 1), limit = pos + m, lo = pos + m * 0.15;
    const near = list.filter(([a, b]) => b > lo && a < limit);
    let best = limit, bestCost = Infinity;
    const reach = 0.05 * m;
    for (const c of new Set([limit, ...near.flatMap(([a, b, kind]) => (kind === 'ink' ? [Math.ceil((b + strip) * 2) / 2, Math.floor((a - strip) * 2) / 2, ...(strip ? [Math.ceil(b * 2) / 2] : [])] : [b, b + 1 + strip, a - 1 - strip])).filter((c) => c > lo && c < limit)])) {
      let cost = (limit - c) / m, cut = 0, whole = 0, rest = false; // cut/whole: Striche an dieser Stelle, die sie kreuzen / die ganz bleiben
      for (const [a, b, kind] of near) {
        const small = kind === 'ink' && b - a < 0.4 * m;
        if (a < c - 0.01 && b > c + 0.01) { if (small) cut++; else cost += kind === 'shape' && b - a > m / 2 ? 0.3 : 100; }
        else {
          if (small && a < c + reach && b > c - reach) whole++;
          if (a < c + strip && b > c - strip) rest = true;
        }
      }
      if (cut) cost += (1.5 * cut) / (cut + whole);
      if (rest) cost += 0.08;
      if (cost < bestCost) { bestCost = cost; best = c; }
    }
    cuts.push(best);
    pos = best;
  }
  cuts.push(total);
  return cuts;
}

/** b ragt über die Schnittkante y: gehört es noch nach oben? Handschrift greift mit g, y, p in die nächste Zeile (und mit
 *  l, t, h in die vorige) – es zählt, neben den Strichen welcher Zeile es steht. rest: Kleines in der Nähe, das nicht kreuzt */
function belongsUp(b, y, rest, reach) {
  let up = 0, down = 0;
  for (const n of rest) {
    if (Math.abs(n.x - b.x) > 8 * reach) continue;
    const o = Math.min(n.y + n.h, b.y + b.h) - Math.max(n.y, b.y);
    if (o > 0) { if (n.y >= y) down += o; else up += o; }
  }
  return up === down ? b.y + b.h / 2 < y : up > down;
}

/** Anmerkungen von unten nach oben als [Original, Kopie fürs Blatt]. Der Stapel steht danach an jeder Anmerkung: auf den
 *  Blättern fehlt, was ihn sonst bestimmt */
const layered = (annots) => stacks(annots).flatMap((g, z) => inOrder(g).map((a) => [a, z || a.z ? { ...a, z } : a]));

/** Zugeschnittene endlose Seite auf Papier verteilen, wie OneNote: die ganze Breite passt auf ein Blatt (dafür wird
 *  verkleinert), nach unten geht es auf dem nächsten Blatt weiter. Auf allen Seiten bleibt Rand.
 *  Liefert je Blatt { k: Maßstab, x, y: Lage der Blattecke auf der endlosen Seite, clip, runs }. runs: die Anmerkungen des
 *  Blatts der Reihe nach, { annots, whole }. Was höchstens in den Rand ragt, steht ganz auf einem Blatt (whole), nur
 *  Größeres läuft über mehrere Blätter und wird auf jedem auf clip begrenzt */
export function sheetsFor(p, [pw, ph]) {
  const c = contentBox(p, true), [ox, oy] = p.fit, x0 = 0 - ox, y0 = 0 - oy; // Anfang der Grundseite
  const k = Math.min(1, pw / p.base[0], c ? (pw - 2 * EDGE) / (c.r - c.l) : 1);
  const W = pw / k, H = ph / k, m = MARGIN / k, side = EDGE / k;
  if (!c) return [{ k, x: x0, y: y0, w: W, h: H, clip: { x: x0, y: y0, w: W, h: H }, runs: [] }];
  const x = Math.min(Math.max(x0, c.r + side - W), c.l - side), top = Math.min(y0, c.t - m);
  const cuts = findCuts(spans(p.annots).map(([a, b, f]) => [a - top, b - top, f]), c.b - top, (first) => H - (first ? m : 2 * m)).map((q) => q + top);
  const sheets = cuts.slice(0, -1).map((y, i) => {
    const sy = y - (i ? m : 0), end = i + 2 === cuts.length ? sy + H : cuts[i + 1];
    return { k, x, y: sy, w: W, h: H, clip: { x, y, w: W, h: end - y }, runs: [] };
  });
  const boxes = p.annots.map(visibleBox);
  const rests = cuts.map((y) => boxes.filter((b) => b.h < 0.4 * H && b.y < y + m && b.y + b.h > y - m && !(b.y < y && b.y + b.h > y)));
  const put = (s, a, whole) => { const r = s.runs[s.runs.length - 1]; if (r?.whole === whole) r.annots.push(a); else s.runs.push({ annots: [a], whole }); };
  // von unten nach oben, sonst läge ein Bild über mehrere Blätter auf den Strichen eines früheren Abschnitts
  const boxOf = new Map(p.annots.map((a, i) => [a, boxes[i]]));
  for (const [q, a] of layered(p.annots)) {
    const b = boxOf.get(q), hit = sheets.map((_, j) => j).filter((j) => b.y < sheets[j].clip.y + sheets[j].clip.h - 0.01 && b.y + b.h > sheets[j].clip.y + 0.01);
    if (hit.length === 2) {
      const [f, g] = hit, y = cuts[g], up = b.y + b.h - y <= 0.9 * m, down = y - b.y <= 0.9 * m;
      if (up || down) { put(sheets[up && (!down || belongsUp(b, y, rests[g], m)) ? f : g], a, true); continue; }
    }
    for (const j of hit) put(sheets[j], a, hit.length === 1);
  }
  return sheets.filter((s) => s.runs.length); // leere Blätter auslassen
}

/** Ist von der Anmerkung in diesem Rechteck wirklich etwas zu sehen? Lange Striche und leere Rahmen haben viel leere Fläche um sich */
export function touches(a, b, x0, y0, x1, y1) {
  if (b.x >= x1 || b.y >= y1 || b.x + b.w <= x0 || b.y + b.h <= y0) return false;
  if (a.type === 'ink' || a.type === 'line') {
    const m = 1 + (a.width || 0) * (a.type === 'line' && a.arrow ? 2.5 : 0.5), pts = a.type === 'ink' ? a.points : [[a.x1, a.y1], [a.x2, a.y2]];
    const l = x0 - m, t = y0 - m, r = x1 + m, u = y1 + m;
    return pts.some(([bx, by], i) => {
      const [ax, ay] = pts[i - 1] || [bx, by];
      let from = 0, to = 1;
      for (const [d, lo, hi] of [[bx - ax, l - ax, r - ax], [by - ay, t - ay, u - ay]]) {
        if (!d) { if (lo > 0 || hi < 0) return false; continue; }
        from = Math.max(from, Math.min(lo / d, hi / d)); to = Math.min(to, Math.max(lo / d, hi / d));
      }
      return from <= to;
    });
  }
  if (a.type === 'text') return textParts(a, b).some((q) => q.x < x1 && q.y < y1 && q.x + q.w > x0 && q.y + q.h > y0);
  if (a.type === 'rect' || a.type === 'ellipse') {
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2, m = 2 + (a.width || 0), rx = b.w / 2 - m, ry = b.h / 2 - m;
    const far = (x, y, m = 0) => ((x - cx) / (b.w / 2 + m)) ** 2 + ((y - cy) / (b.h / 2 + m)) ** 2; // > 1: außerhalb der Ellipse
    if (a.type === 'ellipse' && far(Math.max(x0, Math.min(x1, cx)), Math.max(y0, Math.min(y1, cy)), 1) > 1) return false;
    if (!a.fill && rx > 0 && ry > 0 && (a.type === 'rect' ? x0 > cx - rx && x1 < cx + rx && y0 > cy - ry && y1 < cy + ry : [x0, x1].every((x) => [y0, y1].every((y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 1)))) return false;
  }
  return true;
}

/** Zugeschnittene endlose Seite in lesbarer Größe auf Blätter verteilen, die nebeneinander gelegt ein Raster ergeben (A1, A2 …
 *  nach rechts, B1 … darunter). Benachbarte überlappen sich um GLUE, leere fallen weg. Blätter wie bei sheetsFor, dazu
 *  tile: { name, left, right, up, down } mit den Namen der Nachbarn; area: das ganze Raster für die Übersicht.
 *  Passt alles auch so lesbar auf ein Blatt, kommen die gewöhnlichen Blätter zurück (area null) */
export function tilesFor(p, [pw, ph]) {
  const plain = sheetsFor(p, [pw, ph]), c = contentBox(p, true);
  if (!c || plain[0].k >= READABLE || ((c.r - c.l) / pw) * ((c.b - c.t) / ph) > 20000) return { sheets: plain, area: null };
  const U = pw - 2 * EDGE, V = ph - EDGE - FOOT, pad = 12, x0 = 0 - p.fit[0], y0 = 0 - p.fit[1], R = c.r + pad, B = c.b + pad;
  const fit = (w) => { for (let n = 1; ; n++) { const k = Math.min(1, (n * (U - GLUE) + (n > 1 ? GLUE / 2 : GLUE)) / w); if (k >= NEAR) return [n, k]; } };
  let L = c.l - pad, T = c.t - pad, [n, k] = fit(R - L);
  // steht der Inhalt nah am Anfang der Grundseite, beginnt auch das Blatt dort (mit Randlinie)
  if (T > y0 && T - y0 < 60) T = y0;
  if (L > x0 && L - x0 < 90) { const [n2, k2] = fit(R - x0); if (n2 === n) { L = x0; k = k2; } }
  const cut = (list, from, to, room, k) => (to - from <= room / k ? [from, to] : findCuts(list.map(([a, b, f]) => [a - from, b - from, f]), to - from, (first) => (room - (first ? GLUE / 2 : GLUE)) / k, GLUE / 2 / k).map((q) => q + from));
  const words = columnSpans(p.annots);
  let xs = cut(words, L, R, U, k);
  // Schnitte in Lücken brauchen manchmal eine Spalte mehr: lieber etwas verkleinern als ein fast leeres Blatt
  for (let q = k - 0.01; xs.length - 1 > n && q >= NEAR; q -= 0.01) { const t = cut(words, L, R, U, q); if (t.length < xs.length) { xs = t; k = q; } }
  const ys = cut(spans(p.annots), T, B, V, k), g = GLUE / 2 / k, nx = xs.length - 1, ny = ys.length - 1;
  const at = (cuts, v) => { let lo = 0, hi = cuts.length - 2; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (cuts[m] <= v) lo = m; else hi = m - 1; } return lo; };
  const from = (cuts, i) => cuts[i] - (i ? g : 0), to = (cuts, i) => cuts[i + 1] + (i + 2 < cuts.length ? g : 0);
  const order = layered(p.annots).map(([q, a]) => {
    const b = visibleBox(q), hit = [];
    for (let r = at(ys, b.y - g); r <= at(ys, b.y + b.h + g); r++) for (let i = at(xs, b.x - g); i <= at(xs, b.x + b.w + g); i++) {
      if (touches(q, b, from(xs, i), from(ys, r), to(xs, i), to(ys, r))) hit.push([r * nx + i, touches(q, b, xs[i], ys[r], xs[i + 1], ys[r + 1])]);
    }
    return [a, hit];
  });
  const used = new Set(order.flatMap(([, hit]) => hit.filter((h) => h[1]).map((h) => h[0]))), sheets = new Map();
  const letter = (r) => (r >= 26 ? letter(Math.floor(r / 26) - 1) : '') + String.fromCharCode(65 + (r % 26));
  const name = (r, i) => (r >= 0 && r < ny && i >= 0 && i < nx && used.has(r * nx + i) ? letter(r) + (i + 1) : null);
  for (const id of [...used].sort((a, b) => a - b)) {
    const r = Math.floor(id / nx), i = id % nx, x = from(xs, i), y = from(ys, r);
    sheets.set(id, {
      k, x: x - EDGE / k, y: y - EDGE / k, w: pw / k, h: ph / k, clip: { x, y, w: to(xs, i) - x, h: to(ys, r) - y }, runs: [],
      tile: { name: name(r, i), left: name(r, i - 1), right: name(r, i + 1), up: name(r - 1, i), down: name(r + 1, i), core: { x: xs[i], y: ys[r], w: xs[i + 1] - xs[i], h: ys[r + 1] - ys[r] } },
    });
  }
  for (const [a, hit] of order) {
    const on = hit.map((h) => sheets.get(h[0])).filter(Boolean), whole = on.length === 1, alone = !whole && !isVector(a);
    for (const s of on) { // Bilder und Text über mehrere Blätter einzeln: dann liegen sie nur einmal in der Datei
      const last = s.runs[s.runs.length - 1];
      if (last?.whole === whole && !last.alone && !alone) last.annots.push(a); else s.runs.push({ annots: [a], whole, alone });
    }
  }
  return { sheets: [...sheets.values()], area: { x: L, y: T, w: R - L, h: B - T } };
}

/** Was beim flachen Export endloser Seiten herauskommt: k = kleinster Maßstab, sheets = Blätter (overview: mit Übersicht), w/h = größte Seite (pt) */
export function exportSize(pages, paper, tiles = false) {
  const out = { k: 1, sheets: 0, w: 0, h: 0, overview: false };
  for (const p of pages.filter((p) => p.grow).map(fittedPage)) {
    if (!paper) { out.w = Math.max(out.w, p.w); out.h = Math.max(out.h, p.h); continue; }
    const { sheets: s, area } = tiles ? tilesFor(p, paper) : { sheets: sheetsFor(p, paper) }, over = !!area && s.length > 1;
    out.sheets += Math.max(1, s.length) + (over ? 1 : 0);
    out.overview ||= over;
    for (const q of s) out.k = Math.min(out.k, q.k);
  }
  return out;
}

const PIX = 16e6; // so viele Pixel darf ein Bild haben
/** Große Seiten: statt eines riesigen Bildes nur die Stellen, an denen etwas liegt (sonst sprengt es die Zeichenfläche).
 *  Überlappendes bleibt zusammen, damit keine Naht entsteht; sehr hohe Bereiche werden zwischen den Zeilen geteilt */
export function rasterRegions(annots, size, scale) {
  let rs = annots.map((a) => { const b = visibleBox(a); return { x: b.x - 4, y: b.y - 4, w: b.w + 8, h: b.h + 8 }; });
  for (let again = true; again;) {
    again = false;
    const next = [];
    for (const r of rs) {
      const hit = next.find((q) => q.x < r.x + r.w && q.x + q.w > r.x && q.y < r.y + r.h && q.y + q.h > r.y);
      if (!hit) { next.push({ ...r }); continue; }
      const x = Math.min(hit.x, r.x), y = Math.min(hit.y, r.y);
      hit.w = Math.max(hit.x + hit.w, r.x + r.w) - x; hit.h = Math.max(hit.y + hit.h, r.y + r.h) - y;
      hit.x = x; hit.y = y;
      again = true;
    }
    rs = next;
  }
  const out = [];
  for (const r of rs) {
    const x = Math.max(0, r.x), y = Math.max(0, r.y), w = Math.min(size.w, r.x + r.w) - x, h = Math.min(size.h, r.y + r.h) - y;
    if (w <= 0 || h <= 0) continue;
    const band = Math.max(300, Math.min(2000, PIX / (w * scale * scale)));
    const ys = h > band ? findCuts(spans(annots).map(([a, b, f]) => [a - y, b - y, f]), h, () => band) : [0, h];
    for (let i = 0; i + 1 < ys.length; i++) {
      const q = { x, y: y + ys[i], w, h: ys[i + 1] - ys[i] };
      out.push({ ...q, scale: Math.min(scale, Math.sqrt(PIX / (q.w * q.h)), 16000 / Math.max(q.w, q.h)) });
    }
  }
  return out;
}

