// Dokument-Funktionen: Neu-Dialog, Kopf-/Fußzeilen, Wasserzeichen, Seitenzahlen, Kamera,
// Anhänge, Seiten extrahieren, Dateien zusammenfassen, Wiederherstellen, Sicherungskopie.
import { h, modal, toast, uid, idbGet, idbSet } from './util.js';
import * as platform from './platform.js';
import { Doc, PAPER, PAGE_SIZES } from './doc.js';
import { patternList, patternLabel, patternKey, measureLabel, formatLength } from './draw.js';
import { patternPreview, editPattern } from './patterns.js';
import { buildPdf, renderFullPage, paperSize, MAX_SIDE } from './export.js';
import { contentBox, exportSize, thumbBox } from './endless.js';
import { fillPlaceholders, placeholderDefaults, placeholderHint } from './placeholders.js';
import { t as tr } from './i18n.js';

const row = (label, ctrl) => h('label.form-row', {}, h('span', {}, label), ctrl);
const btns = (okLabel = 'OK') => [{ label: 'Abbrechen', value: false }, { label: okLabel, value: true, primary: true }];

/* ---------- Neues Notizbuch ---------- */
export async function newNotebookDialog(app, endless = false) {
  const s = app.settings;
  let pattern = app.settings.defaultPattern === 'same' ? 'lined' : app.settings.defaultPattern;
  const grid = h('div.pattern-grid');
  const renderGrid = () => {
    grid.innerHTML = '';
    // Seitenform nach Größe/Ausrichtung; gezeigt wird die obere linke Hälfte in doppelter Größe,
    // damit Linien und Kästchen erkennbar sind (die ganze Seite wäre zu fein)
    let [pw, ph] = paper();
    if (orient.value === 'l') [pw, ph] = [ph, pw];
    for (const k of patternList(app.settings)) {
      grid.append(h('div.pattern' + (patternKey(k) === patternKey(pattern) ? '.active' : ''), { onclick: () => { pattern = k; renderGrid(); }, ondblclick: () => ok.click() }, patternPreview(k, pw, ph), h('span', {}, patternLabel(k))));
    }
    grid.append(h('div.pattern.pattern-new', { title: 'Eigenen Hintergrund erstellen', onclick: async () => { const r = await editPattern(app); if (r) { pattern = r.pattern; renderGrid(); } } }, h('div.pattern-plus', {}, '+'), h('span', {}, 'Eigener…')));
  };
  const size = h('select.mini', { onchange: () => sync() }, Object.keys(PAPER).map((k) => h('option', { value: k, selected: k === 'A4' }, k)),
    h('option', { value: 'custom' }, PAGE_SIZES.custom), h('option', { value: 'endless', selected: endless }, 'Endlose Seite (wächst beim Schreiben)'));
  const mm = (key) => h('input.mini', { type: 'number', min: 20, max: 5000, value: s[key], style: { width: '70px' }, oninput: () => renderGrid() });
  const cw = mm('newDocW'), ch = mm('newDocH');
  const customMm = () => [cw, ch].map((el, i) => Math.min(5000, Math.max(20, +el.value || [210, 297][i])));
  const paper = () => (size.value === 'custom' ? customMm().map((v) => (v * 72) / 25.4) : PAPER[size.value] || PAPER.A4);
  const orient = h('select.mini', { onchange: () => renderGrid() }, h('option', { value: 'p' }, 'Hochformat'), h('option', { value: 'l' }, 'Querformat'));
  const count = h('input.mini', { type: 'number', min: 1, max: 500, value: 1 });
  const rows = { custom: row('Eigene Maße (Breite × Höhe in mm)', h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px' } }, cw, '×', ch, 'mm')), orient: row('Seitenausrichtung', orient), count: row('Seiten', count) };
  const hint = h('small', { style: { color: 'var(--muted)', gridColumn: '1 / -1', maxWidth: '520px' } }, 'Wächst beim Schreiben in alle Richtungen. Gespeichert wird nur der beschriebene Teil, mindestens aber A4.');
  const sync = () => {
    const show = (el, on) => { el.style.display = on ? '' : 'none'; };
    show(rows.custom, size.value === 'custom');
    show(rows.orient, !['custom', 'endless'].includes(size.value)); // eigene Maße legen die Ausrichtung schon fest
    show(rows.count, size.value !== 'endless');
    show(hint, size.value === 'endless');
    renderGrid();
  };
  sync();
  const ok = h('button', { hidden: true });
  const body = h('div', {}, grid, h('div.form-grid', {}, row('Größe', size), rows.custom, rows.orient, rows.count, hint), ok);
  const p = modal('Neues Notizbuch', body, btns('Erstellen'), { enterValue: true });
  ok.onclick = () => document.querySelector('.modal-back .btn.primary')?.click();
  if (!(await p)) return;
  const n = app.docs.filter((d) => !d.path && d.name.startsWith(tr('Neues Notizbuch'))).length;
  const grow = size.value === 'endless', custom = size.value === 'custom';
  if (custom) { [s.newDocW, s.newDocH] = customMm(); app.saveSettings(); }
  const doc = Doc.blank(pattern, paper(), grow ? 1 : Math.max(1, Math.min(500, +count.value || 1)), !custom && !grow && orient.value === 'l', grow);
  if (n) doc.name += ' ' + (n + 1);
  app.addDoc(doc);
  app.setTool('pen');
}

/* ---------- Endlose Seite exportieren ---------- */
/** Auswahl: endlose Seiten als eine große Seite oder auf Papier verteilt (breite verkleinert oder nebeneinander), darunter, was dabei herauskommt; null ohne endlose Seiten.
 *  picked: liefert die Seiten, die gerade ausgewählt sind; ändert sich die Auswahl, rows.update() aufrufen */
function endlessRows(app, pages, label, picked = () => pages) {
  if (!pages.some((p) => p.grow)) return null;
  const s = app.settings;
  const { match, custom, ...papers } = PAGE_SIZES;
  const small = (...c) => h('small', { style: { color: 'var(--muted)', gridColumn: '1 / -1', maxWidth: '420px' } }, ...c);
  const info = small(), hint = small(), warn = h('small.warn-text', { style: { gridColumn: '1 / -1', maxWidth: '420px' } });
  const show = () => {
    const one = !endlessSplit(app), r = exportSize(picked(), one ? null : paperSize(endlessSplit(app)), s.endlessTiles), pc = r.k * 100;
    const num = (n) => n.toLocaleString(document.documentElement.lang || 'de', { maximumFractionDigits: n < 10 ? 1 : 0 });
    info.textContent = !picked().some((p) => p.grow) ? '' : one ? `Seitengröße: ${formatLength(r.w)} × ${formatLength(r.h)}` : `Blätter: ${r.sheets}${r.overview ? ' mit Übersicht' : ''} · Größe des Inhalts: ${num(pc)} %`;
    warn.textContent = one ? (Math.max(r.w, r.h) > MAX_SIDE ? 'Sehr große Seite: zum Lesen hineinzoomen. Manche PDF-Programme können so große Seiten nicht richtig anzeigen.' : '') : r.k < 0.35 ? 'Sehr breit: Auf diesem Papier wird alles so klein, dass man es kaum lesen kann. Besser auf mehrere Blätter nebeneinander oder als eine durchgehende Seite ausgeben.' : r.overview && r.sheets > 60 ? 'Sehr viele Blätter: Für so große Notizen ist eine durchgehende Seite meist besser.' : '';
    warn.style.display = warn.textContent ? '' : 'none';
    hint.textContent = s.endlessTiles && !one ? 'Die Blätter ergeben nebeneinander gelegt die ganze Notiz: Sie überlappen sich um etwa 1 cm, leere fallen weg. Die erste Seite zeigt als Übersicht, wo welches Blatt liegt.' : 'Bei einem Papierformat wird die ganze Breite auf ein Blatt verkleinert. Nach unten geht es zwischen den Zeilen auf dem nächsten Blatt weiter.';
    wide.style.display = one ? 'none' : '';
  };
  const sel = h('select.mini', { onchange: (e) => { s.endlessExport = e.target.value; app.saveSettings(); show(); } },
    h('option', { value: 'one' }, 'Eine durchgehende Seite'),
    Object.entries(papers).map(([v, t]) => h('option', { value: v, selected: s.endlessExport === v }, t)));
  const wide = row('Breite Notizen', h('select.mini', { onchange: (e) => { s.endlessTiles = e.target.value === 'tiles'; app.saveSettings(); show(); } },
    h('option', { value: 'fit' }, 'Auf ein Blatt verkleinern'), h('option', { value: 'tiles', selected: s.endlessTiles }, 'Lesbar auf mehrere Blätter nebeneinander')));
  show();
  return Object.assign([row(label, sel), wide, info, warn, hint], { update: show });
}
export const endlessSplit = (app) => (app.settings.endlessExport === 'one' ? null : app.settings.endlessExport);

/** Vor dem flachen Export fragen, wie endlose Seiten ausgegeben werden. false = abgebrochen */
export async function askEndless(app, doc) {
  const rows = endlessRows(app, doc.pages, 'Ausgeben als');
  return !rows || !!(await modal('Endlose Seite exportieren', h('div.form-grid', {}, rows), btns('Exportieren…'), { enterValue: true }));
}

/* ---------- Dateien zusammenfassen ---------- */
export async function mergeFiles(app) {
  const files = await platform.pickPdfs(false, app.startDir('open'));
  if (!files.length) return;
  const doc = Doc.blank('blank', 'A4', 0);
  doc.name = files.length > 1 ? tr('Zusammengefasst') + '.pdf' : files[0].name;
  for (const f of files) {
    try { doc.pages.push(...(await doc.addPdf(f.bytes))); } catch (e) { toast(`„${f.name}“: ${e.message || e}`, true, 5000); }
  }
  if (!doc.pages.length) return;
  doc.dirty = true;
  app.addDoc(doc);
  toast(`${files.length} Datei(en), ${doc.pages.length} Seiten zusammengefasst – mit Strg+S speichern`);
}

/* ---------- Seiten extrahieren ---------- */
export function parseRange(str, n) {
  const out = new Set();
  for (const part of str.split(/[,;]\s*/)) {
    const m = part.trim().match(/^(\d+)?\s*(-\s*(\d+)?)?$/);
    if (!m || (!m[1] && !m[2])) continue;
    const a = m[1] ? +m[1] : 1, b = m[2] ? (m[3] ? +m[3] : n) : a;
    for (let i = Math.max(1, Math.min(a, b)); i <= Math.min(n, Math.max(a, b)); i++) out.add(i - 1);
  }
  return [...out].sort((x, y) => x - y);
}

export async function extractDialog(app) {
  const doc = app.doc;
  if (!doc) return;
  const inp = h('input.mini', { value: String(app.viewer.current + 1), style: { width: '200px' }, placeholder: 'z. B. 1-3, 5' });
  setTimeout(() => inp.select(), 50);
  const ok = await modal('Seiten extrahieren', h('div', {}, row('Seiten', inp), h('small', { style: { color: 'var(--muted)' } }, h('span', {}, 'Bereiche wie „1-3, 5, 8-“'), ` · ${doc.pages.length} `, h('span', {}, 'Seiten'))), btns('Speichern…'), { enterValue: true });
  if (!ok) return;
  const idx = parseRange(inp.value, doc.pages.length);
  if (!idx.length) return toast('Keine gültigen Seiten angegeben', true);
  app.pages.extract(idx);
}

/** Export: nur bestimmte Seiten, wahlweise normal (bearbeitbar) oder flach */
/** "1, 2, 3, 5" → "1-3, 5" */
function compactRange(idx) {
  const out = [];
  for (let i = 0; i < idx.length; i++) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1] === idx[j] + 1) j++;
    out.push(j > i ? `${idx[i] + 1}-${idx[j] + 1}` : String(idx[i] + 1));
    i = j;
  }
  return out.join(', ');
}

/** Export: nur bestimmte Seiten, wahlweise normal (bearbeitbar) oder flach – Auswahl per Text oder Vorschau */
export async function exportPagesDialog(app) {
  const doc = app.doc;
  if (!doc) return;
  const n = doc.pages.length, cur = app.viewer.current;
  const chosen = new Set([cur]);
  let last = null; // für Umschalt+Klick (Bereich)
  const inp = h('input.mini', { value: String(cur + 1), style: { width: '200px' }, placeholder: 'z. B. 1-3, 5',
    oninput: () => { chosen.clear(); parseRange(inp.value, n).forEach((i) => chosen.add(i)); sync(false); } });
  const count = h('span.pick-count');
  const tiles = doc.pages.map((p, i) => h('button.pick-page', { type: 'button', title: `Seite ${i + 1}`, onclick: (e) => {
    const range = e.shiftKey && last != null ? [Math.min(last, i), Math.max(last, i)] : [i, i];
    const on = !chosen.has(i);
    for (let k = range[0]; k <= range[1]; k++) on ? chosen.add(k) : chosen.delete(k);
    last = i;
    sync(true);
  } }, h('div.pick-thumb'), h('span', {}, i + 1)));
  let onPick = () => {}; // unten: Blattzahl der gewählten endlosen Seiten
  const sync = (toText) => {
    onPick();
    tiles.forEach((t, i) => t.classList.toggle('on', chosen.has(i)));
    count.textContent = chosen.size ? `${chosen.size} von ${n} Seiten ausgewählt` : 'Seiten anklicken (Umschalt+Klick = Bereich)';
    if (toText) inp.value = compactRange([...chosen].sort((x, y) => x - y));
  };
  const set = (list) => { chosen.clear(); list.forEach((i) => chosen.add(i)); sync(true); };
  sync(false);
  const mode = h('select.mini', {},
    h('option', { value: 'normal' }, 'Normal (Anmerkungen bleiben in Inkora bearbeitbar)'),
    h('option', { value: 'flat' }, 'Flach (zum Weitergeben, nicht mehr bearbeitbar)'));
  const endless = endlessRows(app, doc.pages, 'Endlose Seite ausgeben als', () => [...chosen].map((i) => doc.pages[i]));
  if (endless) onPick = () => { if (mode.value === 'flat') endless.update(); };
  const endlessBox = endless && h('div.form-grid', { style: { display: 'none' } }, endless);
  if (endless) mode.onchange = () => { endlessBox.style.display = mode.value === 'flat' ? '' : 'none'; onPick(); }; // normal gespeichert bleibt sie eine Seite, sonst wäre sie nicht mehr bearbeitbar
  setTimeout(() => { inp.select(); tiles[cur]?.scrollIntoView({ block: 'nearest' }); }, 50);
  // Vorschaubilder (mit Anmerkungen) nach und nach, die aktuelle Seite zuerst, solange der Dialog offen ist
  (async () => {
    for (const i of [cur, ...doc.pages.keys()].filter((k, j, arr) => arr.indexOf(k) === j)) {
      await new Promise((r) => requestAnimationFrame(r));
      if (!tiles[i].isConnected) return;
      try {
        const t = thumbBox(doc, doc.pages[i]), c = await renderFullPage(doc, doc.pages[i], (110 / t.w) * Math.min(2, devicePixelRatio || 1), t.clip);
        c.style.width = '100%';
        tiles[i].firstChild.append(c);
      } catch { /* Vorschau ist nur Hilfe */ }
    }
  })();
  const ok = await modal('Seiten exportieren', h('div.pick', {},
    row('Seiten', inp),
    h('small', { style: { color: 'var(--muted)', display: 'block', margin: '2px 0 10px' } }, h('span', {}, 'Bereiche wie „1-3, 5, 8-“'), ` · ${n} `, h('span', {}, 'Seiten')),
    row('Art', mode), endlessBox,
    h('div.pick-bar', { style: { marginTop: '10px' } }, count, h('div.spacer'),
      h('button.btn', { type: 'button', onclick: () => set([cur]) }, 'Aktuelle Seite'),
      h('button.btn', { type: 'button', onclick: () => set([...doc.pages.keys()]) }, 'Alle'),
      h('button.btn', { type: 'button', onclick: () => set([]) }, 'Keine')),
    h('div.pick-grid', { style: { maxHeight: '45vh' } }, tiles)), btns('Exportieren…'), { enterValue: true });
  if (!ok) return;
  const idx = [...chosen].sort((x, y) => x - y);
  if (!idx.length) return toast('Keine gültigen Seiten angegeben', true);
  app.pages.extract(idx, mode.value === 'flat');
}

/* ---------- Kopf-/Fußzeilen, Seitenzahlen, Wasserzeichen ---------- */
function fillVars(t, i, n, doc) {
  const now = new Date();
  const loc = document.documentElement.lang || 'de';
  return fillPlaceholders(t, { seite: i + 1, seiten: n, datum: now.toLocaleDateString(loc), zeit: now.toLocaleTimeString(loc, { hour: '2-digit', minute: '2-digit' }), datei: doc.name.replace(/\.pdf$/i, '') });
}

function applyLabels(app, tag, make, range) {
  const doc = app.doc;
  doc.checkpoint();
  const n = doc.pages.length;
  doc.pages.forEach((p, i) => {
    p.annots = p.annots.filter((a) => a.tag !== tag);
    if (!range.includes(i)) return;
    for (const a of make(p, i, n)) if (a.text) p.annots.push({ id: uid(), type: 'label', tag, ...a });
  });
  app.afterPagesChanged();
}

function removeTag(app, tag) {
  const doc = app.doc;
  doc.checkpoint();
  for (const p of doc.pages) p.annots = p.annots.filter((a) => a.tag !== tag);
  app.afterPagesChanged();
}

function textLabel(text, size, color, x, y, align, page, extra = {}) {
  const a = { text, size, color, align, ...extra };
  const w = measureLabel(a) + 4, hh = size * 1.4;
  const left = align === 'left' ? x : align === 'right' ? x - w : x - w / 2;
  return { ...a, x: left, y: y - hh / 2, w, h: hh };
}

export async function headerFooterDialog(app, mode = 'header') {
  const doc = app.doc;
  if (!doc) return;
  const s = app.settings;
  const last = s.lastHF || {};
  const f = (k, def) => h('input.mini.notr', { value: last[k] ?? def, style: { width: '160px' } });
  const D = placeholderDefaults(); // Vorgaben in der App-Sprache; zuletzt benutzte eigene Texte bleiben
  const fields = mode === 'pagenum'
    ? { fl: f('pfl', ''), fc: f('pfc', D.pagenum), fr: f('pfr', '') }
    : { hl: f('hl', ''), hc: f('hc', D.header), hr: f('hr', D.date), fl: f('fl', ''), fc: f('fc', ''), fr: f('fr', D.footer) };
  const size = h('input.mini', { type: 'number', min: 6, max: 48, value: last.size ?? 10 });
  const color = h('input', { type: 'color', value: last.color ?? '#555555' });
  const margin = h('input.mini', { type: 'number', min: 2, max: 60, value: last.margin ?? 12, title: 'Abstand zum Rand in mm' });
  const range = h('input.mini', { value: '1-', style: { width: '120px' } });
  const grid = mode === 'pagenum'
    ? h('div.hf-grid', {}, h('b', {}, 'Fußzeile'), fields.fl, fields.fc, fields.fr)
    : h('div.hf-grid', {}, h('span'), h('small', {}, 'links'), h('small', {}, 'Mitte'), h('small', {}, 'rechts'),
      h('b', {}, 'Kopfzeile'), fields.hl, fields.hc, fields.hr, h('b', {}, 'Fußzeile'), fields.fl, fields.fc, fields.fr);
  const body = h('div', {}, grid,
    h('small.notr', { style: { color: 'var(--muted)', display: 'block', margin: '6px 0 10px' } }, placeholderHint()),
    h('div.form-grid', {}, row('Schriftgröße', size), row('Farbe', color), row('Randabstand (mm)', margin), row('Seiten', range)));
  const tag = mode === 'pagenum' ? 'pagenum' : 'headfoot';
  const r = await modal(mode === 'pagenum' ? 'Seitenzahlen' : 'Kopf- & Fußzeilen', body, [
    { label: 'Entfernen', value: 'remove', danger: true }, ...btns('Anwenden'),
  ], { enterValue: true });
  if (r === 'remove') return removeTag(app, tag);
  if (!r) return;
  const vals = Object.fromEntries(Object.entries(fields).map(([k, el]) => [k, el.value]));
  s.lastHF = { ...last, ...(mode === 'pagenum' ? { pfl: vals.fl, pfc: vals.fc, pfr: vals.fr } : vals), size: +size.value, color: color.value, margin: +margin.value };
  app.saveSettings();
  const m = (+margin.value * 72) / 25.4, fs = +size.value;
  applyLabels(app, tag, (p, i, n) => {
    let { x: x0, y: y0, w, h: hh } = doc.fitBox(p);
    if (p.grow) { // über und unter den Inhalt, nicht darauf
      const c = contentBox(p, true);
      if (c && mode !== 'pagenum' && [vals.hl, vals.hc, vals.hr].some(Boolean) && c.t < y0 + m + fs) { const up = y0 + m + fs - c.t; y0 -= up; hh += up; }
      if (c) hh = Math.max(hh, c.b - y0 + 2 * m + fs);
    }
    const out = [];
    const put = (t, x, y, al) => t && out.push(textLabel(fillVars(t, i, n, doc), fs, color.value, x0 + x, y0 + y, al, p));
    if (mode !== 'pagenum') { put(vals.hl, m, m, 'left'); put(vals.hc, w / 2, m, 'center'); put(vals.hr, w - m, m, 'right'); }
    put(vals.fl, m, hh - m, 'left'); put(vals.fc, w / 2, hh - m, 'center'); put(vals.fr, w - m, hh - m, 'right');
    return out;
  }, parseRange(range.value, doc.pages.length));
}

export async function watermarkDialog(app) {
  const doc = app.doc;
  if (!doc) return;
  const last = app.settings.lastWM || {};
  const text = h('input.mini', { value: last.text ?? tr('Entwurf').toLocaleUpperCase(), style: { width: '220px' } });
  const color = h('input', { type: 'color', value: last.color ?? '#d32f2f' });
  const size = h('input.mini', { type: 'number', min: 10, max: 300, value: last.size ?? 90 });
  const angle = h('input.mini', { type: 'number', min: -90, max: 90, value: last.angle ?? -45 });
  const opacity = h('input', { type: 'range', min: 0.05, max: 1, step: 0.05, value: last.opacity ?? 0.2 });
  const range = h('input.mini', { value: '1-', style: { width: '120px' } });
  setTimeout(() => text.select(), 50);
  const r = await modal('Wasserzeichen', h('div.form-grid', {}, row('Text', text), row('Farbe', color), row('Schriftgröße', size), row('Winkel (°)', angle), row('Deckkraft', opacity), row('Seiten', range)), [
    { label: 'Entfernen', value: 'remove', danger: true }, ...btns('Anwenden'),
  ], { enterValue: true });
  if (r === 'remove') return removeTag(app, 'watermark');
  if (!r || !text.value.trim()) return;
  app.settings.lastWM = { text: text.value, color: color.value, size: +size.value, angle: +angle.value, opacity: +opacity.value };
  app.saveSettings();
  applyLabels(app, 'watermark', (p) => {
    const { x, y, w, h: hh } = doc.fitBox(p);
    return [textLabel(text.value, +size.value, color.value, x + w / 2, y + hh / 2, 'center', p, { angle: +angle.value, opacity: +opacity.value, bold: true })];
  }, parseRange(range.value, doc.pages.length));
}

/** Doppelklick auf eine Beschriftung */
export async function editLabel(app, viewer, pageId, id) {
  const a = viewer.doc.pageById(pageId).annots.find((q) => q.id === id);
  const txt = h('input.mini', { value: a.text, style: { width: '240px' } });
  const size = h('input.mini', { type: 'number', min: 4, max: 300, value: Math.round(a.size) });
  setTimeout(() => txt.select(), 50);
  const ok = await modal('Beschriftung', h('div.form-grid', {}, row('Text', txt), row('Schriftgröße', size)), btns(), { enterValue: true });
  if (!ok) return;
  viewer.doc.checkpoint();
  const cx = a.x + a.w / 2, cy = a.y + a.h / 2, right = a.x + a.w;
  a.text = txt.value;
  a.size = +size.value || a.size;
  a.w = measureLabel(a) + 4; a.h = a.size * 1.4;
  a.x = a.align === 'left' ? a.x : a.align === 'right' ? right - a.w : cx - a.w / 2;
  a.y = cy - a.h / 2;
  viewer.redrawPage(pageId);
}

/* ---------- Kamera ---------- */
export async function cameraDialog(app) {
  if (!app.viewer) return toast('Bitte zuerst ein Dokument öffnen.', true);
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1920 }, height: { ideal: 1080 } } });
  } catch (e) {
    return toast('Keine Kamera verfügbar oder Zugriff verweigert.', true, 4000);
  }
  const video = h('video', { autoplay: true, playsInline: true, muted: true, style: { width: '100%', display: 'block', transformOrigin: 'center' } });
  video.srcObject = stream;
  // Digitaler Zoom: Regler, Mausrad/Touchpad-Pinch, Ziehen verschiebt den Ausschnitt; aufgenommen wird genau der Ausschnitt
  let z = 1, ox = 0, oy = 0; // ox/oy: Versatz der Ausschnittmitte in Videopixeln
  const box = h('div', { style: { width: '640px', maxWidth: '70vw', borderRadius: '8px', background: '#000', overflow: 'hidden', touchAction: 'none', cursor: 'grab' } }, video);
  const zoomIn = h('input', { type: 'range', min: 1, max: 5, step: 0.01, value: 1, style: { flex: 1 }, oninput: () => setZoom(+zoomIn.value) });
  const zoomLbl = h('span', { style: { minWidth: '3.5em', textAlign: 'right' } }, '1,0×');
  const apply = () => {
    const vw = video.videoWidth || 1, vh = video.videoHeight || 1, k = box.clientWidth / vw;
    ox = Math.max(-1, Math.min(1, ox / ((vw - vw / z) / 2 || 1))) * ((vw - vw / z) / 2);
    oy = Math.max(-1, Math.min(1, oy / ((vh - vh / z) / 2 || 1))) * ((vh - vh / z) / 2);
    video.style.transform = `scale(${z}) translate(${-ox * k}px, ${-oy * k}px)`;
    zoomIn.value = z; zoomLbl.textContent = z.toFixed(1).replace('.', ',') + '×';
  };
  const setZoom = (v) => { z = Math.max(1, Math.min(5, v)); apply(); };
  box.addEventListener('wheel', (e) => { e.preventDefault(); setZoom(z * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002))); }, { passive: false });
  const touches = new Map();
  box.addEventListener('pointerdown', (e) => { box.setPointerCapture(e.pointerId); touches.set(e.pointerId, [e.clientX, e.clientY]); });
  box.addEventListener('pointermove', (e) => {
    const p = touches.get(e.pointerId);
    if (!p) return;
    if (touches.size === 2) { // Zwei Finger: Abstand ändert den Zoom
      const [a, b] = [...touches.values()], d0 = Math.hypot(a[0] - b[0], a[1] - b[1]);
      touches.set(e.pointerId, [e.clientX, e.clientY]);
      const [c, d] = [...touches.values()], d1 = Math.hypot(c[0] - d[0], c[1] - d[1]);
      if (d0) setZoom(z * d1 / d0);
      return;
    }
    const s = (video.videoWidth || 1) / box.clientWidth / z;
    ox -= (e.clientX - p[0]) * s; oy -= (e.clientY - p[1]) * s;
    touches.set(e.pointerId, [e.clientX, e.clientY]);
    apply();
  });
  const up = (e) => touches.delete(e.pointerId);
  box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up);
  const devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
  const sel = h('select.mini', { onchange: async () => {
    stream.getTracks().forEach((t) => t.stop());
    stream = await navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: sel.value } } });
    video.srcObject = stream;
    ox = oy = 0; setZoom(1);
  } }, devices.map((d, i) => h('option', { value: d.deviceId }, d.label || `Kamera ${i + 1}`)));
  const zoomRow = h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', marginTop: '8px' } }, 'Zoom', zoomIn, zoomLbl);
  // Dokument-Modus (gemerkt): Blatt finden und gerade ziehen, Papier weiß / Schrift dunkler
  const S = app.settings;
  const opt = (key, label, hint) => h('label', { title: hint, style: { display: 'flex', alignItems: 'center', gap: '6px', marginTop: '6px' } },
    h('input', { type: 'checkbox', checked: !!S[key], onchange: (e) => { S[key] = e.target.checked; app.saveSettings(); } }), label);
  const scanRow = h('div', {}, opt('scanCrop', 'Dokument: Blatt erkennen, gerade ziehen und an die Seite anpassen', 'Das Blatt wird aus dem Bild ausgeschnitten, entzerrt und füllt die Seite'),
    opt('scanEnhance', 'Dokument: Papier weiß, Schrift dunkler', 'Schatten und Grauschleier verschwinden, Text wird besser lesbar'));
  const ok = await modal('Bild von Kamera', h('div', {}, devices.length > 1 ? h('div', { style: { marginBottom: '8px' } }, sel) : null, box, zoomRow, scanRow), btns('Aufnehmen'), { enterValue: true });
  let url = null, fill = false;
  if (ok && video.videoWidth) {
    const vw = video.videoWidth, vh = video.videoHeight, sw = Math.round(vw / z), sh = Math.round(vh / z);
    let c = h('canvas', { width: sw, height: sh });
    c.getContext('2d').drawImage(video, (vw - sw) / 2 + ox, (vh - sh) / 2 + oy, sw, sh, 0, 0, sw, sh);
    if (S.scanCrop || S.scanEnhance) {
      const { scanDocument } = await import('./scan.js');
      c = scanDocument(c, { crop: !!S.scanCrop, enhance: !!S.scanEnhance });
      if (S.scanCrop && !c.cropped) toast('Kein Blatt erkannt – das ganze Bild wird eingefügt.', false, 3500);
      fill = !!S.scanCrop;
    }
    url = c.toDataURL('image/jpeg', 0.9);
  }
  stream.getTracks().forEach((t) => t.stop());
  if (url) app.insertImage(url, null, null, fill);
}

/* ---------- Anhänge ---------- */
export async function addAttachment(app) {
  const doc = app.doc;
  if (!doc) return;
  const files = await new Promise((res) => {
    const inp = h('input', { type: 'file', multiple: true });
    inp.onchange = () => res([...inp.files]);
    inp.oncancel = () => res([]);
    inp.click();
  });
  for (const f of files) doc.attachments.push({ name: f.name, data: new Uint8Array(await f.arrayBuffer()) });
  if (files.length) { doc.markDirty(true); app.sidebar.show('attach'); toast(`${files.length} Anhang/Anhänge hinzugefügt`); }
}

/** Dateien, die beim Öffnen Programme oder Makros starten können */
const RISKY = new Set(('exe com scr pif bat cmd ps1 psm1 vbs vbe js jse wsf wsh hta msi msp msc jar lnk url reg cpl dll sys inf scf chm hlp appx msix appxbundle msixbundle application appref-ms iso img vhd vhdx xll wll '
  + 'docm dotm xlsm xltm xlam xlsb pptm potm ppam ppsm sldm sh bash zsh command app pkg dmg deb rpm run appimage desktop scpt workflow terminal py pyw pl rb').split(' '));
export const isRisky = (name) => { const m = /\.([^.]+)$/.exec(name.replace(/[.\s]+$/, '')); return !!m && RISKY.has(m[1].toLowerCase()); };

export async function saveAttachment(app, at) {
  const name = at.name.replace(/[\\/:*?"<>|]/g, '_'), ext = (name.split('.').pop() || 'bin').toLowerCase();
  if (isRisky(name) && !(await modal('Vorsicht bei diesem Anhang', h('div', {}, h('p', {}, h('b.notr', {}, at.name)), h('p', {}, 'Diese Datei kann Programme starten und deinem Computer schaden. Speichere sie nur, wenn du weißt, woher sie kommt.')),
    [{ label: 'Abbrechen', value: false, primary: true }, { label: 'Trotzdem speichern', value: true, danger: true }]))) return;
  const path = await platform.pickSavePath(name, ext, 'Anhang', app.startDir('export'));
  if (path) { await platform.saveBytes(path, at.data, true); toast('Gespeichert ✓'); }
}

/* ---------- Automatisch wiederherstellen ---------- */
const REC = 'recovery';
/** Vor einem Neustart alle ungespeicherten Dokumente sichern. false = mindestens eines ließ sich nicht sichern */
export async function saveRecoveryNow(app) {
  const store = (await idbGet(REC)) || {};
  try {
    for (const d of app.docs) if (d.dirty) store[d.id] = { name: d.name, path: d.path, t: Date.now(), bytes: await buildPdf(d, { overlay: false }), restart: true };
    await idbSet(REC, store);
    return true;
  } catch (e) { console.warn('Sichern vor dem Neustart', e); return false; }
}

export function startRecovery(app) {
  const tick = async () => {
    clearTimeout(app.recT);
    app.recT = setTimeout(tick, Math.max(1, app.settings.recoveryMinutes || 3) * 60000);
    if (!app.settings.recovery) return;
    const store = (await idbGet(REC)) || {};
    let changed = false;
    for (const d of app.docs) {
      if (!d.dirty || d.locked || d._recVer === d.undoStack.length + ':' + d.redoStack.length) continue;
      try {
        store[d.id] = { name: d.name, path: d.path, t: Date.now(), bytes: await buildPdf(d, { overlay: false }) };
        d._recVer = d.undoStack.length + ':' + d.redoStack.length;
        await idbSet(REC, store); // sofort: scheitert das nächste Dokument, ist dieses schon sicher
      } catch (e) { console.warn('Wiederherstellungsdaten', e); }
    }
    for (const id of Object.keys(store)) if (!app.docs.some((d) => d.id === id && d.dirty)) { delete store[id]; changed = true; }
    if (changed) await idbSet(REC, store);
  };
  app.recT = setTimeout(tick, 30000);
}

export async function clearRecovery(doc) {
  const store = await idbGet(REC);
  if (store?.[doc.id]) { delete store[doc.id]; await idbSet(REC, store); }
}

export async function offerRecovery(app) {
  const store = await idbGet(REC);
  const items = Object.values(store || {});
  if (!items.length) return;
  const list = h('ul', {}, items.map((it) => h('li', {}, `${it.name} – ${new Date(it.t).toLocaleString(document.documentElement.lang || 'de')}`)));
  const r = await modal('Ungespeicherte Änderungen gefunden', h('div', {}, h('p', {}, items.every((it) => it.restart) ? 'Vor dem Update waren diese Dokumente nicht gespeichert:' : 'Inkora wurde nicht ordnungsgemäß beendet. Diese Dokumente können wiederhergestellt werden:'), list), [
    { label: 'Verwerfen', value: false, danger: true }, { label: 'Wiederherstellen', value: true, primary: true },
  ]);
  await idbSet(REC, {});
  if (!r) return;
  for (const it of items) {
    try {
      const doc = await Doc.open({ name: it.name, path: it.path, bytes: it.bytes });
      // Original-Datei als Basis behalten, damit Speichern wie gewohnt funktioniert
      doc.markDirty(true);
      app.addDoc(doc);
    } catch (e) { toast('Wiederherstellen fehlgeschlagen: ' + it.name, true); }
  }
}

/* ---------- Sicherungskopie ---------- */
export async function backupFile(path) {
  if (!platform.isTauri || !path || path.startsWith('download:')) return;
  try { await platform.writeFile(path + '.bak', await platform.readFile(path)); } catch { /* neue Datei */ }
}
