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
