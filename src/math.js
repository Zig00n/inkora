// Formeln (LaTeX → MathML), Wertetabellen, Wahrheitstabellen und KV-Diagramme.
import temml from 'temml';
import { h, modal, toast, uid, numCombo, escapeHtml as esc } from './util.js';
import { calc, formatNumber } from './schreibhilfen.js';

const field = (value, props = {}) => h('input.mini', { value, onkeydown: (e) => { if (e.key !== 'Escape') e.stopPropagation(); }, ...props });

/* ================= Boolesche Ausdrücke ================= */
const TOKENS = [[/^(∧|&&?|·|\*|AND\b|UND\b)/i, '&'], [/^(∨|\|\|?|\+|OR\b|ODER\b)/i, '|'], [/^(⊕|\^|XOR\b)/i, '^'], [/^(¬|!|~|NOT\b|NICHT\b)/i, '!'], [/^['’]/, "'"], [/^\(/, '('], [/^\)/, ')'], [/^[01]/, 'num'], [/^[A-Za-z]\d*/, 'var']];

/** Parst z. B. „A & !B | C'“, „AB + ¬C“, „A und B“ → f(werte); wirft bei Fehlern */
export function parseBool(src) {
  const toks = [];
  let s = src.trim();
  while (s) {
    const hit = TOKENS.map(([re, t]) => [re.exec(s)?.[0], t]).find(([m]) => m);
    if (!hit) throw new Error(`Zeichen „${s[0]}“ verstehe ich nicht`);
    toks.push({ t: hit[1], v: hit[0] });
    s = s.slice(hit[0].length).trimStart();
  }
  let i = 0;
  const peek = () => toks[i]?.t;
  const atom = () => {
    const k = toks[i++];
    let f;
    if (k?.t === '!') { const g = atom(); return (e) => !g(e); }
    if (k?.t === '(') { f = or(); if (toks[i++]?.t !== ')') throw new Error('Klammer fehlt'); }
    else if (k?.t === 'num') f = () => k.v === '1';
    else if (k?.t === 'var') f = (e) => { const n = k.v.toUpperCase(); if (!(n in e)) throw new Error(`Variable „${k.v}“ fehlt oben`); return e[n]; };
    else throw new Error('Ausdruck ist unvollständig');
    while (peek() === "'") { i++; const g = f; f = (e) => !g(e); }
    return f;
  };
  const chain = (next, op, comb, implicit = []) => () => {
    let f = next();
    while (peek() === op || implicit.includes(peek())) {
      if (peek() === op) i++;
      const a = f, b = next();
      f = (e) => { const p = a(e), q = b(e); return comb(p, q); };
    }
    return f;
  };
  const and = chain(atom, '&', (a, b) => a && b, ['var', '!', '(', 'num']); // „AB“ ohne Zeichen = UND
  const xor = chain(and, '^', (a, b) => a !== b);
  const or = chain(xor, '|', (a, b) => a || b);
  const f = or();
  if (i < toks.length) throw new Error('Ausdruck ist unvollständig');
  return f;
}

/** Werte (0/1/X/'') aller Zeilen: aus Ausdruck oder Minterm-Liste „1,3,5 x: 7“; leer = leere Zellen */
export function boolValues(vars, src) {
  const n = 2 ** vars.length;
  if (!src.trim()) return Array(n).fill('');
  if (/^[\d\s,;]+(x\s*:[\d\s,;]*)?$/i.test(src.trim()) && (/[,;]|x\s*:/i.test(src) || +src >= 2)) {
    const [ones, dc = ''] = src.split(/x\s*:/i);
    const nums = (t) => new Set((t.match(/\d+/g) || []).map(Number));
    const a = nums(ones), b = nums(dc);
    for (const v of [...a, ...b]) if (v >= n) throw new Error(`Feld ${v} gibt es bei ${vars.length} Variablen nicht`);
    return Array.from({ length: n }, (_, k) => (a.has(k) ? '1' : b.has(k) ? 'X' : '0'));
  }
  const f = parseBool(src);
  return Array.from({ length: n }, (_, k) => (f(Object.fromEntries(vars.map((v, j) => [v.toUpperCase(), !!((k >> (vars.length - 1 - j)) & 1)]))) ? '1' : '0'));
}

const gray = (bits) => (bits === 1 ? ['0', '1'] : ['00', '01', '11', '10']);
/** Aufteilung eines KV-Diagramms (2–4 Variablen): rows/cols = Gray-Codes, idx(r,c) = Zeile der Wahrheitstabelle */
export function kvLayout(n) {
  const rb = n >> 1, rows = gray(rb), cols = gray(n - rb);
  return { rows, cols, rb, idx: (r, c) => parseInt(rows[r] + cols[c], 2) };
}

const cell = (tag, text, style = '') => `<${tag} style="min-width:34px;text-align:center;${tag === 'th' ? 'background:#eef1f6;font-weight:600;' : ''}${style}">${text === '' ? '<br>' : text}</${tag}>`;
const table = (rows) => `<table><tbody>${rows.map((r) => `<tr>${r.join('')}</tr>`).join('')}</tbody></table>`;

export function kvHtml(vars, vals, name = '', showIdx = false) {
  const { rows, cols, rb, idx } = kvLayout(vars.length);
  const val = (k) => (showIdx ? `<sup style="font-size:.6em;color:#888">${k}</sup> ` : '') + vals[k];
  return (name ? `<div><b>${esc(name)}</b></div>` : '') + table([
    [cell('th', `${esc(vars.slice(0, rb).join(''))} \\ ${esc(vars.slice(rb).join(''))}`), ...cols.map((c) => cell('th', c))],
    ...rows.map((r, i) => [cell('th', r), ...cols.map((_, j) => cell('td', val(idx(i, j)), 'height:30px;vertical-align:middle;'))]),
  ]);
}

export function truthHtml(vars, vals, name = 'Y') {
  const n = vars.length;
  return table([
    [...vars, name].map((v) => cell('th', esc(v))),
    ...vals.map((v, k) => [...vars.map((_, j) => cell('td', (k >> (n - 1 - j)) & 1)), cell('td', v)]),
  ]);
}

/** Wertetabelle: exprs = Funktionen von x; names = Spaltenköpfe; fill = Werte eintragen */
export function valueTable(exprs, xs, { rad = true, fill = true } = {}) {
  const head = exprs.map((e, i) => cell('th', esc(e ? `${'fghk'[i] || 'f' + i}(x) = ${e}` : 'y')));
  return table([[cell('th', 'x'), ...head], ...xs.map((x) => [cell('td', formatNumber(x)), ...exprs.map((e) => {
    if (!e || !fill) return cell('td', '');
    try { return cell('td', formatNumber(Math.round(calc(e, { x, rad }) * 1e4) / 1e4)); } catch { return cell('td', '–'); }
  })])]);
}

/* ================= Einfügen ================= */
function measureBox(html, font, size) {
  const probe = h('div.tb', { style: { width: 'max-content', visibility: 'hidden', fontFamily: font, fontSize: size + 'px' }, html });
  document.body.append(probe);
  const r = { w: Math.ceil(probe.offsetWidth) + 4, h: Math.ceil(probe.offsetHeight) };
  probe.remove();
  return r;
}

/** Textfeld mit fertigem Inhalt in die Mitte der Ansicht legen (oder an die Schreibmarke, wenn gerade getippt wird) */
export function insertBox(app, html, extra = {}) {
  const v = app.viewer;
  if (!v) return toast('Bitte zuerst ein Dokument öffnen.', true);
  if (v.editing && app.text.restore()) {
    document.execCommand('insertHTML', false, html);
    app.text.onInput();
    return;
  }
  const s = app.settings;
  const size = measureBox(html, s.textFont, extra.size || s.textSize);
  const { page, x, y } = app.viewCenter(size.w, size.h);
  const a = { id: uid(), type: 'text', x, y, ...size, html, font: s.textFont, size: s.textSize, ...extra };
  v.doc.checkpoint();
  page.annots.push(a);
  app.setTool('select');
  v.redrawPage(page.id);
  v.setSelection(page.id, [a.id]);
}

const formulaHtml = (tex) => temml.renderToString(tex, { displayMode: true, throwOnError: false });

const SNIPPETS = [['a/b', '\\frac{a}{b}'], ['√', '\\sqrt{x}'], ['ⁿ√', '\\sqrt[n]{x}'], ['xⁿ', '^{2}'], ['xₙ', '_{n}'], ['Σ', '\\sum_{i=1}^{n} '], ['∫', '\\int_{a}^{b} f(x)\\,dx'], ['lim', '\\lim_{x \\to \\infty} '], ['( )', '\\left( x \\right)'], ['Matrix', '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}'], ['Fälle {', '\\begin{cases} a & x>0 \\\\ b & x<0 \\end{cases}'], ['Vektor', '\\vec{a}'], ['x̄', '\\overline{A}'], ['±', '\\pm '], ['·', '\\cdot '], ['≠', '\\neq '], ['≤', '\\leq '], ['≥', '\\geq '], ['≈', '\\approx '], ['→', '\\to '], ['⇒', '\\Rightarrow '], ['∞', '\\infty '], ['∈', '\\in '], ['∧', '\\land '], ['∨', '\\lor '], ['¬', '\\lnot '], ['⊕', '\\oplus '], ['α', '\\alpha '], ['β', '\\beta '], ['γ', '\\gamma '], ['δ', '\\delta '], ['ε', '\\varepsilon '], ['λ', '\\lambda '], ['μ', '\\mu '], ['π', '\\pi '], ['φ', '\\varphi '], ['ω', '\\omega '], ['Δ', '\\Delta '], ['Ω', '\\Omega '], ['ℝ', '\\mathbb{R}'], ['°', '^\\circ ']];

/** Formel eingeben; annot = bestehende Formel ändern */
export async function formulaDialog(app, viewer, pageId, annot) {
  let size = annot?.size || 22;
  const ta = h('textarea.formula-in', { value: annot?.tex || '', rows: 3, spellcheck: false, placeholder: 'z. B.  x = \\frac{-b \\pm \\sqrt{b^2-4ac}}{2a}' });
  const prev = h('div.formula-prev');
  const show = () => { prev.style.fontSize = size + 'px'; prev.innerHTML = ta.value.trim() ? formulaHtml(ta.value) : '<small style="color:#888">Vorschau</small>'; };
  ta.oninput = show;
  ta.onkeydown = (e) => { if (e.key !== 'Escape') e.stopPropagation(); };
  const put = (tex) => {
    const a = ta.selectionStart;
    const first = /\{([^{}\\]+)\}/.exec(tex.replace(/\\(begin|end)\{\w+\}/g, (m) => '·'.repeat(m.length)));
    ta.setRangeText(tex, a, ta.selectionEnd, 'end');
    ta.focus();
    if (first) ta.setSelectionRange(a + first.index + 1, a + first.index + 1 + first[1].length); // ersten Platzhalter markieren
    show();
  };
  show();
  setTimeout(() => ta.focus(), 50);
  const ok = await modal(annot ? 'Formel ändern' : 'Formel einfügen', h('div.math-dlg', {},
    h('div.snip-grid', {}, SNIPPETS.map(([l, t]) => h('button.btn', { type: 'button', title: t, onmousedown: (e) => e.preventDefault(), onclick: () => put(t) }, l))),
    ta,
    h('div.form-row', {}, h('span', {}, 'Größe'), numCombo(size, [12, 16, 20, 22, 28, 36, 48, 72], (s) => { size = s; show(); }, 'Größe').el,
      h('small', { style: { color: 'var(--muted)' } }, 'Schreibweise wie LaTeX, die Knöpfe helfen. Hoch: x^2 · Tief: x_1')),
    prev), [{ label: 'Abbrechen', value: false }, { label: annot ? 'Ändern' : 'Einfügen', value: true, primary: true }], { sticky: true });
  const tex = ta.value.trim();
  if (!ok || !tex) return;
  const html = formulaHtml(tex);
  if (!annot) return insertBox(app, html, { tex, size });
  const a = viewer.doc.pageById(pageId)?.annots.find((q) => q.id === annot.id);
  if (!a) return;
  viewer.doc.checkpoint();
  Object.assign(a, { tex, size, html }, measureBox(html, a.font, size));
  viewer.redrawPage(pageId);
}

/** Wertetabelle y = f(x) */
export async function valueTableDialog(app) {
  const num = (v) => field(v, { type: 'number', step: 'any' });
  const f = field('x^2', { style: { width: '280px' } });
  const from = num(-3), to = num(3), step = num(1);
  const unit = h('select.mini', {}, h('option', { value: 'rad' }, 'Bogenmaß'), h('option', { value: 'deg' }, 'Grad'));
  const empty = h('input', { type: 'checkbox' });
  const prev = h('div.math-prev');
  const build = () => {
    const a = +from.value, b = +to.value, s = Math.abs(+step.value) || 1;
    const n = Math.min(200, Math.floor(Math.abs(b - a) / s + 1e-9) + 1);
    const xs = Array.from({ length: n }, (_, i) => +(a + Math.sign(b - a || 1) * i * s).toFixed(10));
    return valueTable(f.value.split(';').map((t) => t.trim().replace(/^[a-z]\s*(\(x\))?\s*=/i, '').trim()), xs, { rad: unit.value === 'rad', fill: !empty.checked });
  };
  const show = () => { prev.innerHTML = '<div class="tb">' + build() + '</div>'; };
  for (const el of [f, from, to, step, unit, empty]) el.oninput = show;
  show();
  const ok = await modal('Wertetabelle', h('div.math-dlg', {},
    h('div.form-row', {}, h('span', {}, 'f(x) ='), f),
    h('small', { style: { color: 'var(--muted)' } }, 'Mehrere Funktionen mit ; trennen. Möglich: + − * / ^ ( ) sqrt() sin() cos() tan() ln() log() abs() pi e'),
    h('div.form-row', {}, h('span', {}, 'x von'), from, h('span', {}, 'bis'), to, h('span', {}, 'Schritt'), step, unit),
    h('label.tool-check', {}, empty, 'Werte leer lassen (zum selbst Ausfüllen)'), prev),
  [{ label: 'Abbrechen', value: false }, { label: 'Einfügen', value: true, primary: true }], { sticky: true });
  if (ok) insertBox(app, build());
}

/** KV-Diagramm (kind = 'kv') oder Wahrheitstabelle (kind = 'truth') */
export async function kvDialog(app, kind = 'kv') {
  const kv = kind === 'kv', min = kv ? 2 : 1, max = kv ? 4 : 6;
  const vars = field('A, B, C, D', { style: { width: '150px' } });
  const name = field('Y', { style: { width: '70px' } });
  const src = field('', { style: { width: '280px' }, placeholder: 'leer = zum selbst Ausfüllen' });
  const idxBox = h('input', { type: 'checkbox' });
  const prev = h('div.math-prev'), err = h('div.math-err');
  let manual = new Map(), vals = [];
  const names = () => {
    const l = vars.value.split(/[\s,;]+/).filter(Boolean);
    return (l.length === 1 && l[0].length > 1 && !/\d/.test(l[0]) ? [...l[0]] : l).slice(0, max); // „ABC“ = A, B, C
  };
  const html = () => (kv ? kvHtml(names(), vals, name.value.trim(), idxBox.checked) : truthHtml(names(), vals, name.value.trim() || 'Y'));
  const show = () => {
    const vs = names();
    err.textContent = '';
    if (vs.length < min) { err.textContent = `Bitte ${min} bis ${max} Variablen angeben.`; return; }
    try { vals = boolValues(vs, src.value); } catch (e) { err.textContent = e.message; vals = Array(2 ** vs.length).fill(''); }
    for (const [k, v] of manual) if (k < vals.length) vals[k] = v;
    prev.innerHTML = '<div class="tb">' + html() + '</div>';
  };
  for (const el of [vars, src]) el.oninput = () => { manual = new Map(); show(); };
  name.oninput = idxBox.oninput = show;
  // Klick auf eine Zelle: leer → 0 → 1 → X
  prev.onclick = (e) => {
    const td = e.target.closest('td');
    if (!td) return;
    const n = names().length;
    let k = td.parentElement.rowIndex - 1;
    if (kv) k = kvLayout(n).idx(k, td.cellIndex - 1);
    else if (td.cellIndex !== n) return;
    manual.set(k, { '': '0', 0: '1', 1: 'X', X: '' }[vals[k]]);
    show();
  };
  show();
  const ok = await modal(kv ? 'KV-Diagramm' : 'Wahrheitstabelle', h('div.math-dlg', {},
    h('div.form-row', {}, h('span', {}, 'Variablen'), vars, h('span', {}, 'Ausgang'), name),
    h('div.form-row', {}, h('span', {}, 'Werte'), src),
    h('small', { style: { color: 'var(--muted)' } }, 'Ausdruck (z. B. A & !B | C  oder  AB + C\') oder Feldnummern mit 1 (z. B. 1, 3, 5 x: 7). Zellen in der Vorschau kann man anklicken.'),
    kv ? h('label.tool-check', {}, idxBox, 'Feldnummern anzeigen') : null, err, prev),
  [{ label: 'Abbrechen', value: false }, { label: 'Einfügen', value: true, primary: true }], { sticky: true });
  if (ok && names().length >= min) insertBox(app, html());
}

/* ================= Funktionsgraphen ================= */
const GRAPH_COLORS = ['#1971c2', '#e03131', '#2f9e44', '#f08c00'];
const niceStep = (range) => { const r = range / 8, p = 10 ** Math.floor(Math.log10(r)), m = r / p; return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p; };

/** Graph als Canvas: W×H in pt, res = Pixel pro pt. exprs leer → leeres Koordinatensystem zum selbst Zeichnen */
export function graphCanvas({ exprs, xmin, xmax, ymin, ymax, grid = true, label = true, rad = true, W = 360, H = 270, res = 3 }) {
  const fns = exprs.map((e) => (x) => { try { return calc(e, { x, rad }); } catch { return NaN; } });
  const N = 600, samples = fns.map((f) => Array.from({ length: N + 1 }, (_, i) => { const x = xmin + ((xmax - xmin) * i) / N; return [x, f(x)]; }));
  if (!(ymax > ymin)) { // automatisch: Werte ohne Ausreißer (Polstellen)
    const ys = samples.flat().map((p) => p[1]).filter(isFinite).sort((a, b) => a - b);
    const lo = ys[Math.floor(ys.length * 0.02)] ?? -5, hi = ys[Math.ceil(ys.length * 0.98) - 1] ?? 5;
    const pad = (hi - lo || 2) * 0.1;
    ymin = Math.min(lo - pad, 0); ymax = Math.max(hi + pad, 0);
    if (ymax - ymin < 1e-9) { ymin -= 1; ymax += 1; }
  }
  const c = document.createElement('canvas');
  c.width = W * res; c.height = H * res;
  const ctx = c.getContext('2d');
  ctx.scale(res, res);
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
  const m = 14, px = (x) => m + ((x - xmin) / (xmax - xmin)) * (W - 2 * m), py = (y) => H - m - ((y - ymin) / (ymax - ymin)) * (H - 2 * m);
  const ax = Math.min(Math.max(px(0), m), W - m), ay = Math.min(Math.max(py(0), m), H - m); // Achsen am Rand, wenn 0 außerhalb
  const sx = niceStep(xmax - xmin), sy = niceStep(ymax - ymin);
  const ticks = (a, b, s) => { const out = []; for (let v = Math.ceil(a / s) * s; v <= b + s * 1e-9; v += s) out.push(+v.toFixed(10)); return out; };
  ctx.lineWidth = 0.5; ctx.strokeStyle = '#dde3ec';
  if (grid) {
    for (const x of ticks(xmin, xmax, sx)) { ctx.beginPath(); ctx.moveTo(px(x), m); ctx.lineTo(px(x), H - m); ctx.stroke(); }
    for (const y of ticks(ymin, ymax, sy)) { ctx.beginPath(); ctx.moveTo(m, py(y)); ctx.lineTo(W - m, py(y)); ctx.stroke(); }
  }
  // Achsen mit Pfeilen
  ctx.strokeStyle = ctx.fillStyle = '#333'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(m - 6, ay); ctx.lineTo(W - m + 6, ay); ctx.moveTo(ax, H - m + 6); ctx.lineTo(ax, m - 6); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(W - m + 8, ay); ctx.lineTo(W - m + 2, ay - 3); ctx.lineTo(W - m + 2, ay + 3); ctx.fill();
  ctx.beginPath(); ctx.moveTo(ax, m - 8); ctx.lineTo(ax - 3, m - 2); ctx.lineTo(ax + 3, m - 2); ctx.fill();
  ctx.font = 'italic 9px sans-serif';
  ctx.textAlign = 'right'; ctx.fillText('x', W - 2, ay - 5);
  ctx.textAlign = 'left'; ctx.fillText('y', ax + 5, 9);
  ctx.font = '7px sans-serif'; ctx.fillStyle = '#555';
  ctx.textAlign = 'center';
  for (const x of ticks(xmin, xmax, sx)) if (Math.abs(x) > sx / 2) { ctx.fillRect(px(x) - 0.25, ay - 2, 0.5, 4); ctx.fillText(formatNumber(x), px(x), ay + 9); }
  ctx.textAlign = 'right';
  for (const y of ticks(ymin, ymax, sy)) if (Math.abs(y) > sy / 2) { ctx.fillRect(ax - 2, py(y) - 0.25, 4, 0.5); ctx.fillText(formatNumber(y), ax - 4, py(y) + 2.5); }
  // Kurven, an Polstellen / Lücken unterbrochen
  ctx.save(); ctx.beginPath(); ctx.rect(m, m, W - 2 * m, H - 2 * m); ctx.clip();
  ctx.lineWidth = 1.6; ctx.lineJoin = 'round';
  samples.forEach((pts, k) => {
    ctx.strokeStyle = GRAPH_COLORS[k % GRAPH_COLORS.length];
    ctx.beginPath();
    let pen = false, prev = null;
    for (const [x, y] of pts) {
      if (!isFinite(y) || (prev != null && Math.abs(y - prev) > (ymax - ymin) * 2)) { pen = false; prev = isFinite(y) ? y : null; continue; }
      pen ? ctx.lineTo(px(x), py(y)) : ctx.moveTo(px(x), py(y));
      pen = true; prev = y;
    }
    ctx.stroke();
  });
  ctx.restore();
  if (label && exprs.length) { // Funktionsterme oben links
    ctx.font = '9px sans-serif'; ctx.textAlign = 'left';
    const lines = exprs.map((e, k) => `${'fghk'[k] || 'f' + k}(x) = ${e}`);
    const bw = Math.max(...lines.map((t) => ctx.measureText(t).width)) + 10;
    ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.fillRect(m + 4, m + 2, bw, lines.length * 12 + 4);
    lines.forEach((t, k) => { ctx.fillStyle = GRAPH_COLORS[k % GRAPH_COLORS.length]; ctx.fillText(t, m + 9, m + 13 + k * 12); });
  }
  return c;
}

/** Funktionsgraph zeichnen lassen; empty = nur Koordinatensystem zum selbst Zeichnen */
export async function graphDialog(app, empty = false) {
  const num = (v, w = '64px') => field(v, { type: 'number', step: 'any', style: { width: w } });
  const f = field(empty ? '' : 'x^2 - 2', { style: { width: '280px' }, placeholder: 'leer = nur Koordinatensystem' });
  const xmin = num(-5), xmax = num(5), ymin = num(''), ymax = num('');
  ymin.placeholder = ymax.placeholder = 'auto';
  const unit = h('select.mini', {}, h('option', { value: 'rad' }, 'Bogenmaß'), h('option', { value: 'deg' }, 'Grad'));
  const grid = h('input', { type: 'checkbox', checked: true });
  const label = h('input', { type: 'checkbox', checked: true });
  const prev = h('div.math-prev.graph-prev');
  const opts = (res) => ({
    exprs: f.value.split(';').map((t) => t.trim().replace(/^[a-z]\s*(\(x\))?\s*=/i, '').trim()).filter(Boolean),
    xmin: +xmin.value, xmax: +xmax.value, ymin: ymin.value === '' ? NaN : +ymin.value, ymax: ymax.value === '' ? NaN : +ymax.value,
    grid: grid.checked, label: label.checked, rad: unit.value === 'rad', res,
  });
  const show = () => {
    const o = opts(2);
    if (!(o.xmax > o.xmin)) { prev.textContent = '„x bis“ muss größer als „x von“ sein.'; return; }
    const c = graphCanvas(o);
    c.style.width = '360px';
    prev.replaceChildren(c);
  };
  for (const el of [f, xmin, xmax, ymin, ymax, unit, grid, label]) el.oninput = el.onchange = show;
  show();
  setTimeout(() => f.focus(), 50);
  const ok = await modal(empty ? 'Koordinatensystem' : 'Funktionsgraph', h('div.math-dlg', {},
    h('div.form-row', {}, h('span', {}, 'f(x) ='), f),
    h('small', { style: { color: 'var(--muted)' } }, 'Mehrere Funktionen mit ; trennen · leer lassen für ein leeres Koordinatensystem zum selbst Zeichnen. Möglich: + − * / ^ ( ) sqrt() sin() cos() tan() ln() log() abs() pi e'),
    h('div.form-row', {}, h('span', {}, 'x von'), xmin, h('span', {}, 'bis'), xmax, h('span', {}, 'y von'), ymin, h('span', {}, 'bis'), ymax, unit),
    h('div.form-row', {}, h('label.tool-check', {}, grid, 'Gitter'), h('label.tool-check', {}, label, 'Funktionsterm anzeigen')),
    prev),
  [{ label: 'Abbrechen', value: false }, { label: 'Einfügen', value: true, primary: true }], { sticky: true });
  if (!ok) return;
  const o = opts(4);
  if (!(o.xmax > o.xmin)) return toast('„x bis“ muss größer als „x von“ sein.', true);
  app.insertImage(graphCanvas(o).toDataURL('image/png'), undefined, 360);
}
