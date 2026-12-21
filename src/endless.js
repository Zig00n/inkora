// Endlose Seite (wie in OneNote): wächst mit dem Inhalt in alle Richtungen. Koordinaten bleiben dabei, wie sie sind –
// links und oberhalb des Anfangs werden sie negativ, p.x/p.y (≤ 0) ist die linke obere Ecke der Seite. Hier: Grenzen des
// Inhalts, Zuschnitt für Speichern/Export und das Aufteilen auf Papierseiten, ohne etwas zu zerschneiden.
import { bbox, inOrder, stacks } from './draw.js';
import { textMetrics } from './rasterize.js';

const EDGE = 28; // Rand um den Inhalt beim Speichern (≈ 1 cm), bei breitem Inhalt anteilig mehr
const MARGIN = 34; // Rand oben/unten auf aufgeteilten Seiten (≈ 12 mm auf dem Papier, egal wie stark verkleinert wird)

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

/** Schnittstellen zwischen 0 und total, höchstens max(ob erstes Stück) auseinander. Bevorzugt Lücken im Inhalt, möglichst weit hinten.
 *  Durch lange Linien und große Rahmen darf es gehen, sonst bliebe das halbe Blatt leer – die laufen auf dem nächsten weiter.
 *  Ragen zwischen zwei Zeilen Handschrift nur einzelne Ober- und Unterlängen herein, ist das auch gut: sheetsFor lässt sie ganz. */
export function findCuts(list, total, max) {
  const cuts = [0];
  let pos = 0;
  while (total - pos > max(cuts.length === 1) + 0.5) {
    const m = max(cuts.length === 1), limit = pos + m, lo = pos + m * 0.15;
    const near = list.filter(([a, b]) => b > lo && a < limit);
    let best = limit, bestCost = Infinity;
    const reach = 0.05 * m;
    for (const c of new Set([limit, ...near.flatMap(([, b, kind]) => (kind === 'ink' ? [Math.ceil(b * 2) / 2] : [b, b + 1])).filter((c) => c > lo && c < limit)])) {
      let cost = (limit - c) / m, cut = 0, whole = 0; // cut/whole: Striche an dieser Stelle, die sie kreuzen / die ganz bleiben
      for (const [a, b, kind] of near) {
        const small = kind === 'ink' && b - a < 0.4 * m;
        if (a < c - 0.01 && b > c + 0.01) { if (small) cut++; else cost += kind === 'shape' && b - a > m / 2 ? 0.3 : 100; }
        else if (small && a < c + reach && b > c - reach) whole++;
      }
      if (cut) cost += (1.5 * cut) / (cut + whole);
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
  // von unten nach oben, sonst läge ein Bild über mehrere Blätter auf den Strichen eines früheren Abschnitts. Der Stapel
  // steht danach an jeder Anmerkung: auf den Blättern fehlt, was ihn sonst bestimmt
  const boxOf = new Map(p.annots.map((a, i) => [a, boxes[i]]));
  for (const [q, z] of stacks(p.annots).flatMap((g, z) => inOrder(g).map((a) => [a, z]))) {
    const a = z || q.z ? { ...q, z } : q, b = boxOf.get(q), hit = sheets.map((_, j) => j).filter((j) => b.y < sheets[j].clip.y + sheets[j].clip.h - 0.01 && b.y + b.h > sheets[j].clip.y + 0.01);
    if (hit.length === 2) {
      const [f, g] = hit, y = cuts[g], up = b.y + b.h - y <= 0.9 * m, down = y - b.y <= 0.9 * m;
      if (up || down) { put(sheets[up && (!down || belongsUp(b, y, rests[g], m)) ? f : g], a, true); continue; }
    }
    for (const j of hit) put(sheets[j], a, hit.length === 1);
  }
  return sheets.filter((s) => s.runs.length); // leere Blätter auslassen
}

/** Was beim flachen Export endloser Seiten herauskommt: k = kleinster Maßstab, sheets = Blätter, w/h = größte Seite (pt) */
export function exportSize(pages, paper) {
  const out = { k: 1, sheets: 0, w: 0, h: 0 };
  for (const p of pages.filter((p) => p.grow).map(fittedPage)) {
    if (!paper) { out.w = Math.max(out.w, p.w); out.h = Math.max(out.h, p.h); continue; }
    const s = sheetsFor(p, paper);
    out.sheets += Math.max(1, s.length);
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

