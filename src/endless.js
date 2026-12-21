// Endlose Seite (wie in OneNote): wächst nach rechts und unten mit dem Inhalt. Hier: Grenzen des Inhalts,
// Zuschnitt für Speichern/Export und das Aufteilen auf Papierseiten, ohne etwas zu zerschneiden.
import { bbox } from './draw.js';
import { textMetrics } from './rasterize.js';

const EDGE = 28; // Rand um den Inhalt beim Speichern (≈ 1 cm)
const MARGIN = 34; // Rand oben/unten auf aufgeteilten Seiten (≈ 12 mm)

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

/** Rechte und untere Grenze des Inhalts. exact: Textfelder ausmessen (für Export), sonst schnell mit gespeicherter Größe */
export function contentEnd(p, exact = false) {
  let r = 0, b = 0;
  for (const a of p.annots) {
    const q = exact ? visibleBox(a) : bbox(a);
    if (q.x + q.w > r) r = q.x + q.w;
    if (q.y + q.h > b) b = q.y + q.h;
  }
  return { r, b };
}

/** Endlose Seite auf den Inhalt zugeschnitten (mindestens die Grundgröße) – so wird sie gespeichert und exportiert */
export function fittedPage(p) {
  if (!p.grow) return p;
  const { r, b } = contentEnd(p, true);
  return { ...p, w: Math.max(p.base[0], Math.ceil(r + EDGE)), h: Math.max(p.base[1], Math.ceil(b + EDGE)) };
}

/** Bereiche [von, bis, Form?], die nicht zerschnitten werden sollen. Text zählt zeilenweise, damit lange Felder umbrechen können */
function spans(annots, axis) {
  const out = [];
  for (const a of annots) {
    const b = visibleBox(a);
    if (a.type === 'text' && axis === 'y') for (const [t, e] of textMetrics(a).lines) out.push([a.y + t, a.y + e]);
    else { const shape = ['line', 'rect', 'ellipse'].includes(a.type); out.push(axis === 'y' ? [b.y, b.y + b.h, shape] : [b.x, b.x + b.w, shape]); }
  }
  return out;
}

/** Schnittstellen zwischen 0 und total, höchstens max(ob erstes Stück) auseinander. Bevorzugt Lücken im Inhalt, möglichst weit hinten.
 *  Durch lange Linien und große Rahmen darf es gehen, sonst bliebe das halbe Blatt leer – die laufen auf dem nächsten weiter. */
export function findCuts(list, total, max) {
  const cuts = [0];
  let pos = 0;
  while (total - pos > max(cuts.length === 1) + 0.5) {
    const m = max(cuts.length === 1), limit = pos + m, lo = pos + m * 0.15;
    const near = list.filter(([a, b]) => b > lo && a < limit);
    let best = limit, bestCost = Infinity;
    for (const c of [limit, ...near.flatMap(([, b]) => [b, b + 1]).filter((c) => c > lo && c < limit)]) {
      let cost = (limit - c) / m;
      for (const [a, b, shape] of near) if (a < c - 0.01 && b > c + 0.01) cost += shape && b - a > m / 2 ? 0.3 : 100;
      if (cost < bestCost) { bestCost = cost; best = c; }
    }
    cuts.push(best);
    pos = best;
  }
  cuts.push(total);
  return cuts;
}

/** Zugeschnittene endlose Seite auf Papier verteilen.
 *  Liefert je Blatt { k: Maßstab, x, y: Lage der Blattecke auf der endlosen Seite, clip: gezeigter Ausschnitt } */
export function sheetsFor(p, [pw, ph]) {
  const hits = (b, r) => b.x < r.x + r.w && b.x + b.w > r.x && b.y < r.y + r.h && b.y + b.h > r.y;
  // passt die Breite nicht, wird verkleinert – aber höchstens auf die Hälfte, darüber hinaus mehrere Spalten
  const cols = Math.max(1, Math.ceil((p.w * 0.5) / pw - 0.01));
  const k = cols > 1 ? 0.5 : Math.min(1, pw / p.w);
  const W = pw / k, H = ph / k, m = MARGIN / k;
  const xs = cols > 1 ? findCuts(spans(p.annots, 'x'), p.w, (first) => W - (first ? m : 2 * m)) : [0, p.w];
  const out = [];
  for (let c = 0; c + 1 < xs.length; c++) {
    const col = { x: xs[c], y: 0, w: xs[c + 1] - xs[c], h: p.h };
    const inCol = p.annots.filter((a) => hits(visibleBox(a), col));
    if (!inCol.length && out.length) continue;
    const ys = findCuts(spans(inCol, 'y'), p.h, (first) => H - (first ? m : 2 * m));
    for (let r = 0; r + 1 < ys.length; r++) {
      const clip = { ...col, y: ys[r], h: ys[r + 1] - ys[r] };
      if (out.length && !inCol.some((a) => hits(visibleBox(a), clip))) continue; // leere Blätter auslassen
      out.push({ k, x: clip.x - (c ? m : 0), y: clip.y - (r ? m : 0), w: W, h: H, clip });
    }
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
    const ys = h > band ? findCuts(spans(annots, 'y').map(([a, b, f]) => [a - y, b - y, f]), h, () => band) : [0, h];
    for (let i = 0; i + 1 < ys.length; i++) {
      const q = { x, y: y + ys[i], w, h: ys[i + 1] - ys[i] };
      out.push({ ...q, scale: Math.min(scale, Math.sqrt(PIX / (q.w * q.h)), 16000 / Math.max(q.w, q.h)) });
    }
  }
  return out;
}

