// OneNote-artige Helfer: AutoKorrektur, Rechnen beim Tippen, automatische Listen, Freihand → Form.

/* ================= Rechnen: „12*3=“ → „12*3=36“ ================= */
/** Sicherer Rechner (kein eval): + − * / ^ %, Klammern, Komma-Dezimalen, sqrt/sin/cos/tan/log/ln/abs, pi, e.
 *  vars: {x: 3, rad: true} für Funktionen (erlaubt dann auch „2x“, „3(x+1)“); rad = Winkel im Bogenmaß */
export function calc(src, vars = null) {
  const s = src.replace(/\s+/g, '').replace(/×/g, '*').replace(/÷|:/g, '/').replace(/−/g, '-').replace(/,/g, '.');
  let i = 0;
  const peek = () => s[i];
  const num = () => {
    const m = /^(\d+\.?\d*|\.\d+)/.exec(s.slice(i));
    if (!m) throw 0;
    i += m[0].length;
    return parseFloat(m[0]);
  };
  const ang = vars?.rad ? 1 : Math.PI / 180;
  const FN = { sqrt: Math.sqrt, wurzel: Math.sqrt, sin: (x) => Math.sin(x * ang), cos: (x) => Math.cos(x * ang), tan: (x) => Math.tan(x * ang), log: Math.log10, ln: Math.log, abs: Math.abs };
  const atom = () => {
    if (peek() === '(') { i++; const v = expr(); if (s[i++] !== ')') throw 0; return v; }
    if (peek() === '-') { i++; return -pow(); } // −x² = −(x²)
    if (peek() === '+') { i++; return atom(); }
    const m = /^[a-zA-Zäöü]+/.exec(s.slice(i));
    if (m) {
      let n = m[0].toLowerCase();
      if (vars && n[0] === 'x') n = 'x'; // „xsin(x)“ → x · sin(x)
      i += n.length;
      if (vars && n === 'x') return vars.x;
      if (n === 'pi') return Math.PI;
      if (n === 'e') return Math.E;
      if (!FN[n]) throw 0;
      return FN[n](atom());
    }
    let v = num();
    if (peek() === '%') { i++; v /= 100; }
    return v;
  };
  const pow = () => { const b = atom(); if (peek() === '^') { i++; return b ** pow(); } return b; };
  const term = () => {
    let v = pow();
    while (peek() === '*' || peek() === '/' || (vars && /[a-z(]/i.test(peek() || ''))) {
      if (/[a-z(]/i.test(peek())) v *= pow(); // „2x“
      else v = s[i++] === '*' ? v * pow() : v / pow();
    }
    return v;
  };
  const expr = () => {
    let v = term();
    while (peek() === '+' || peek() === '-') v = s[i++] === '+' ? v + term() : v - term();
    return v;
  };
  const v = expr();
  if (i !== s.length || !isFinite(v)) throw 0;
  return v;
}

export function formatNumber(v) {
  const r = Math.round(v * 1e10) / 1e10;
  return r.toLocaleString('de-DE', { maximumFractionDigits: 10, useGrouping: false });
}

/** Findet einen Rechenausdruck am Ende von text (endet mit „=“) → Ergebnis-Text oder null */
export function mathAtEnd(text) {
  const m = /([\d(][\d\s.,+\-−*×/÷:^%()a-zA-Z]*?)=$/.exec(text);
  if (!m) return null;
  const ex = m[1];
  if (!/[+\-−*×/÷:^%]|[a-z]\(/i.test(ex.replace(/^[-+]/, ''))) return null; // nur eine Zahl → nichts tun
  try { return formatNumber(calc(ex)); } catch { return null; }
}

/* ================= AutoKorrektur ================= */
export const REPLACEMENTS = [
  ['(c)', '©'], ['(r)', '®'], ['(tm)', '™'], ['(e)', '€'], ['<=>', '⇔'], ['=>', '⇒'], ['<=', '⇐'],
  ['->', '→'], ['<-', '←'], ['--', '–'], ['...', '…'], [':)', '🙂'], [':-)', '🙂'], [':(', '🙁'], [';)', '😉'], [':D', '😄'],
  ['+-', '±'], ['!=', '≠'], ['~=', '≈'], ['1/2', '½'], ['1/4', '¼'], ['3/4', '¾'],
];
const WEEKDAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];

/**
 * Korrigiert das Wort vor dem Cursor (beim Tippen von Leerzeichen/Enter/Satzzeichen).
 * text = Text des aktuellen Absatzes bis zum Cursor. Liefert { len, text } (letzte len Zeichen ersetzen) oder null.
 */
export function correctWord(text, opts) {
  const m = /(\S+)$/.exec(text);
  if (!m) return null;
  let w = m[1];
  const before = text.slice(0, text.length - w.length);
  const orig = w;
  if (opts.replace !== false) {
    const hit = REPLACEMENTS.find(([a]) => w === a || (a === '...' && w.endsWith(a))); // „…“ auch direkt nach einem Wort
    if (hit) w = w.slice(0, -hit[0].length) + hit[1];
  }
  if (opts.twoCaps !== false && /^[A-ZÄÖÜ]{2}[a-zäöüß]{2,}$/.test(w)) w = w[0] + w.slice(1).toLowerCase();
  if (opts.weekdays !== false && WEEKDAYS.includes(w.toLowerCase()) && w[0] === w[0].toLowerCase()) w = w[0].toUpperCase() + w.slice(1);
  if (opts.capSentence !== false && /^[a-zäöü]/.test(w) && /(^|[.!?]\s+)$/.test(before) && !/\d\.\s+$/.test(before) && !/^(www\.|https?:)/.test(w)) {
    w = w[0].toUpperCase() + w.slice(1);
  }
  return w === orig ? null : { len: orig.length, text: w };
}

/** Listen-Kürzel am Absatzanfang: „-“, „*“, „•“ → Aufzählung, „1.“ „1)“ „a)“ → Nummerierung */
export function listTrigger(lineText) {
  if (/^[-*•]$/.test(lineText)) return 'insertUnorderedList';
  if (/^(1[.)]|a\))$/.test(lineText)) return 'insertOrderedList';
  return null;
}

/* ================= Freihand → Form ================= */
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function segDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

/**
 * Erkennt Linie, Rechteck, Ellipse, Dreieck in einem Freihand-Strich.
 * Liefert { type:'line'|'rect'|'ellipse'|'triangle', ... } in Seitenkoordinaten oder null.
 */
export function recognizeShape(pts) {
  if (pts.length < 4) return null;
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += dist(pts[i - 1], pts[i]);
  if (L < 12) return null;
  const a = pts[0], b = pts[pts.length - 1];
  const chord = dist(a, b);
  // Linie: alle Punkte nah an der Sehne
  if (chord > 0.85 * L) {
    const dev = Math.max(...pts.map((p) => segDist(p, a, b)));
    if (dev < Math.max(1.5, chord * 0.06)) return { type: 'line', x1: a[0], y1: a[1], x2: b[0], y2: b[1] };
  }
  if (chord > 0.25 * L) return null; // nicht geschlossen
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const w = x1 - x0, h = y1 - y0, diag = Math.hypot(w, h);
  if (w < 6 || h < 6) return null;
  const mean = (f) => pts.reduce((s, p) => s + f(p), 0) / pts.length / diag;
  // Rechteck: Abstand zur nächsten Kante; Ecken müssen auch erreicht werden
  const eRect = mean(([x, y]) => Math.min(x - x0, x1 - x, y - y0, y1 - y));
  const corners = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const cornerHit = corners.every((c) => Math.min(...pts.map((p) => dist(p, c))) < diag * 0.12);
  // Ellipse
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = w / 2, ry = h / 2;
  const eEll = mean(([x, y]) => {
    const ang = Math.atan2((y - cy) / ry, (x - cx) / rx);
    return dist([x, y], [cx + rx * Math.cos(ang), cy + ry * Math.sin(ang)]);
  });
  // Dreieck: zwei entfernteste Punkte + weitester Punkt von deren Verbindung
  let A = pts[0], B = pts[0], best = 0;
  for (let i = 0; i < pts.length; i += 2) for (let j = i + 1; j < pts.length; j += 2) {
    const d = dist(pts[i], pts[j]);
    if (d > best) { best = d; A = pts[i]; B = pts[j]; }
  }
  let C = A, bc = 0;
  for (const p of pts) { const d = segDist(p, A, B); if (d > bc) { bc = d; C = p; } }
  const eTri = bc > diag * 0.2 ? mean((p) => Math.min(segDist(p, A, B), segDist(p, B, C), segDist(p, C, A))) : Infinity;
  const cand = [['rect', cornerHit ? eRect : Infinity], ['ellipse', eEll], ['triangle', eTri]].sort((p, q) => p[1] - q[1]);
  const [type, err] = cand[0];
  if (err > 0.045) return null;
  if (type === 'triangle') return { type, points: [A, B, C].map(([x, y]) => [x, y]) };
  return { type, x: x0, y: y0, w, h };
}

/** Wandelt eine Ink-Anmerkung in eine Form-Anmerkung (gleiche ID, Farbe, Breite) um, sonst null */
export function inkToShape(a) {
  const r = recognizeShape(a.points);
  if (!r) return null;
  const base = { id: a.id, color: a.color, width: a.width, ...(a.opacity ? { opacity: a.opacity } : {}) };
  if (r.type === 'line') return { ...base, type: 'line', arrow: false, x1: r.x1, y1: r.y1, x2: r.x2, y2: r.y2 };
  if (r.type === 'triangle') return { ...base, type: 'ink', straight: true, closed: true, points: r.points.map(([x, y]) => [+x.toFixed(2), +y.toFixed(2), 0.5]) };
  return { ...base, type: r.type, x: r.x, y: r.y, w: r.w, h: r.h, fill: null };
}
