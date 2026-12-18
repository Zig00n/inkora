// Seitenhintergründe: Vorschau, eigene Hintergründe erstellen, Liste verwalten (löschen, zurücksetzen).
import { h, modal } from './util.js';
import { CUSTOM_PATTERN, patternShapes, patternLabel, patternKey, patternList } from './draw.js';
import { PAPER } from './doc.js';

/** Vorschau: obere linke Hälfte der Seite in doppelter Größe, damit Linien und Kästchen erkennbar sind; whole = ganze Seite */
export function patternPreview(pattern, pw = PAPER.A4[0], ph = PAPER.A4[1], box = 100, whole = false) {
  const cw = Math.round(pw >= ph ? box : box * pw / ph), chh = Math.round(pw >= ph ? box * ph / pw : box);
  const dpr = Math.min(3, devicePixelRatio || 1), sc = (cw * dpr) / (whole ? pw : pw / 2);
  const c = h('canvas', { width: cw * dpr, height: chh * dpr, style: { width: cw + 'px', height: chh + 'px' } });
  const ctx = c.getContext('2d');
  ctx.scale(sc, sc);
  ctx.fillStyle = pattern?.paper || '#fff';
  ctx.fillRect(0, 0, pw, ph);
  const { lines, dots } = patternShapes(pattern, pw, ph);
  for (const l of lines) {
    ctx.strokeStyle = l.c === '#c9d3e3' ? '#94a3bf' : l.c; // Hilfslinien in der kleinen Vorschau kräftiger
    ctx.lineWidth = Math.max(l.lw, dpr / sc); // mindestens 1 Bildschirmpixel
    ctx.beginPath(); ctx.moveTo(l.x1, l.y1); ctx.lineTo(l.x2, l.y2); ctx.stroke();
  }
  for (const d of dots) {
    ctx.fillStyle = d.c;
    ctx.beginPath(); ctx.arc(d.x, d.y, Math.max(d.r, dpr / sc), 0, Math.PI * 2); ctx.fill();
  }
  return c;
}

const store = (app, list) => { app.settings.patterns = list; app.saveSettings(); };

/** Fenster „Eigener Hintergrund“. Liefert { pattern, saved } oder null (abgebrochen).
 *  base: eigener Hintergrund zum Bearbeiten (wird beim Speichern in der Liste ersetzt) */
export async function editPattern(app, base) {
  const p = { ...CUSTOM_PATTERN, ...(base && typeof base === 'object' ? base : {}) };
  const prev = h('div.pattern-edit-prev');
  const paint = () => prev.replaceChildren(patternPreview(p, undefined, undefined, 300, true)) // ganze Seite: auch der untere Rand ist sichtbar;
  const set = (k, v) => { p[k] = v; paint(); };
  const row = (label, ctrl, hint) => h('label.form-row', {}, h('span', {}, label, hint ? h('small', {}, ' ' + hint) : null), ctrl);
  const num = (k, min, max, step) => h('input.mini', { type: 'number', min, max, step, value: p[k], oninput: (e) => set(k, +e.target.value), onkeydown: (e) => e.stopPropagation() });
  const col = (k) => h('input', { type: 'color', value: p[k], oninput: (e) => set(k, e.target.value) });
  const name = h('input.mini', { value: p.name, style: { width: '180px' }, oninput: (e) => (p.name = e.target.value.trim() || CUSTOM_PATTERN.name), onkeydown: (e) => e.stopPropagation() });
  paint();
  const body = h('div.pattern-edit', {}, prev, h('div.form-grid', {},
    row('Name', name),
    row('Muster', h('select.mini', { onchange: (e) => set('type', e.target.value) },
      [['lines', 'Linien'], ['grid', 'Kästchen'], ['dots', 'Punkte'], ['blank', 'Leer']].map(([v, t]) => h('option', { value: v, selected: p.type === v }, t)))),
    row('Abstand', num('step', 2, 40, 0.5), 'mm'),
    row('Linienstärke', num('lw', 0.1, 4, 0.1), 'pt'),
    row('Linienfarbe', col('color')),
    row('Rand oben', num('top', 0, 100, 1), 'mm'),
    row('Rand unten', num('bottom', 0, 100, 1), 'mm'),
    row('Randlinie links', num('margin', 0, 100, 1), 'mm, 0 = keine'),
    row('Papierfarbe', col('paper'))));
  const r = await modal('Eigener Hintergrund', body, [{ label: 'Abbrechen', value: null }, { label: 'Nur anwenden', value: 'apply' }, { label: 'Speichern', value: 'save', primary: true }]);
  if (!r) return null;
  if (r === 'save') {
    const list = [...patternList(app.settings)];
    const i = base ? list.findIndex((x) => patternKey(x) === patternKey(base)) : -1;
    if (i >= 0) list[i] = p; else list.push(p);
    store(app, list);
  }
  return { pattern: p, saved: r === 'save' };
}

/** Fenster „Hintergründe verwalten“: löschen, eigene bearbeiten, neu, alles zurücksetzen */
export async function managePatterns(app) {
  const wrap = h('div.pattern-manage');
  const render = () => {
    const list = patternList(app.settings);
    wrap.replaceChildren(...list.map((k, i) => h('div.pm-row', {}, patternPreview(k, undefined, undefined, 44), h('span', {}, patternLabel(k)),
      typeof k === 'object' ? h('button.btn', { onclick: async () => { if (await editPattern(app, k)) render(); } }, 'Bearbeiten') : null,
      h('button.btn.danger', { disabled: list.length <= 1, title: list.length <= 1 ? 'Mindestens ein Hintergrund bleibt' : null, onclick: () => { store(app, list.filter((_, j) => j !== i)); render(); } }, 'Löschen'))));
  };
  render();
  const foot = h('div', { style: { display: 'flex', gap: '8px', marginTop: '10px' } },
    h('button.btn', { onclick: async () => { if (await editPattern(app)) render(); } }, 'Neuer Hintergrund…'),
    h('button.btn', { title: 'Gelöschte kommen zurück, eigene werden entfernt', onclick: () => { delete app.settings.patterns; app.saveSettings(); render(); } }, 'Alle auf Standard zurücksetzen'));
  await modal('Hintergründe verwalten', h('div', {}, wrap, foot), [{ label: 'Fertig', value: true, primary: true }]);
}
