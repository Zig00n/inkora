import * as L from 'lucide';

let counter = 0;
export const uid = () => Date.now().toString(36) + (++counter).toString(36) + Math.random().toString(36).slice(2, 5);

/** Kleiner DOM-Helfer: h('div.cls#id', {attrs, onclick}, ...children) */
export function h(sel, props = {}, ...kids) {
  const [tag, ...rest] = sel.split(/(?=[.#])/);
  const el = document.createElement(tag || 'div');
  for (const r of rest) {
    if (r[0] === '.') el.classList.add(r.slice(1));
    else el.id = r.slice(1);
  }
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'html') el.innerHTML = v;
    else if (k in el && (typeof v !== 'string' || k === 'value')) el[k] = v; // value als Eigenschaft: sonst bleibt <textarea> leer
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

export const isMac = /Mac/.test(navigator.platform);
export const isWindows = /Win/.test(navigator.platform);
/** Linux-Version: WebKitGTK statt Chromium (WebView2) bzw. WebKit von macOS */
export const isWebKitGTK = /Linux/.test(navigator.userAgent) && !/Chrome|Android/.test(navigator.userAgent);
/** Tastenkürzel in der Schreibweise des Systems (macOS: ⌘ ⌥ ⇧) */
export const keyText = (t) => (isMac && t ? t.replace(/Strg\s?(?=[+−-])\+?\s?/g, '⌘').replace(/Umschalt\+/g, '⇧').replace(/\bAlt\+/g, '⌥').replace(/\bEntf\b/g, '⌫') : t);

/** Lucide-Icon als SVG-Element (Name in PascalCase). */
export function icon(name) {
  const def = L[name] || L.Circle;
  return L.createElement(def);
}

/** QuickInfo-Stil (Einstellung): full = mit Beschreibung & Kürzel, short = nur Name, off = keine */
export const uiPrefs = { tips: 'full' };
export function tipText(title) {
  if (!title || uiPrefs.tips === 'off') return '';
  return uiPrefs.tips === 'short' ? title.replace(/\s*[(–].*$/s, '') : keyText(title);
}

export function iconBtn(iconName, title, onclick, opts = {}) {
  const b = h('button.icon-btn', { title: tipText(title), onclick, type: 'button' }, icon(iconName));
  if (opts.label) {
    b.classList.add('labeled');
    b.append(h('span.lbl', {}, opts.label));
  }
  if (opts.small) b.classList.add('small');
  if (opts.keepFocus) b.addEventListener('mousedown', (e) => e.preventDefault());
  return b;
}

export function toast(msg, err = false, ms = 2600) {
  const t = h('div.toast' + (err ? '.err' : ''), {}, msg);
  document.getElementById('toast-root').append(t);
  setTimeout(() => t.remove(), ms);
}

/** Modal-Dialog. buttons: [{label, value, primary, danger}] → Promise(value) */
export function modal(title, content, buttons = [{ label: 'OK', value: true, primary: true }], opts = {}) {
  return new Promise((resolve) => {
    const root = document.getElementById('modal-root');
    const close = (v) => {
      back.remove();
      document.removeEventListener('keydown', onKey, true);
      resolve(v);
    };
    const onKey = (e) => {
      if (root.lastElementChild !== back) return; // nur das oberste Fenster
      if (e.key === 'Escape') { e.stopPropagation(); close(opts.escValue ?? null); }
      if (e.key === 'Enter' && opts.enterValue !== undefined && e.target.tagName !== 'TEXTAREA') { e.stopPropagation(); close(opts.enterValue); }
    };
    const back = h('div.modal-back', {
      onmousedown: (e) => { if (e.target === back && !opts.sticky) close(opts.escValue ?? null); },
    },
      h('div.modal', {},
        h('header', {}, title),
        h('div.content', {}, content),
        h('footer', {}, buttons.map((b) =>
          h('button.btn' + (b.primary ? '.primary' : '') + (b.danger ? '.danger' : ''), { onclick: () => close(typeof b.value === 'function' ? b.value() : b.value) }, b.label)))));
    root.append(back);
    document.addEventListener('keydown', onKey, true);
    back.querySelector('.btn.primary')?.focus();
  });
}

/** Kontextmenü. items: [{label, icon, kbd, onclick, disabled} | '-' | HTMLElement] */
export function menu(x, y, items) {
  const root = document.getElementById('menu-root');
  root.innerHTML = '';
  const m = h('div.menu');
  const close = () => { m.remove(); document.removeEventListener('pointerdown', away, true); };
  const away = (e) => { if (!m.contains(e.target)) close(); };
  for (const it of items) {
    if (it === '-') m.append(h('div.sep'));
    else if (it instanceof Node) m.append(it);
    else m.append(h('div.mi' + (it.disabled ? '.disabled' : ''), {
      onclick: () => { close(); it.onclick?.(); },
    }, it.icon ? icon(it.icon) : null, h('span', {}, it.label), it.kbd ? h('span.kbd', {}, keyText(it.kbd)) : null));
  }
  root.append(m);
  const r = m.getBoundingClientRect();
  m.style.left = Math.min(x, innerWidth - r.width - 6) + 'px';
  m.style.top = Math.min(y, innerHeight - r.height - 6) + 'px';
  setTimeout(() => document.addEventListener('pointerdown', away, true));
  m.close = close;
  return m;
}

export function hsvToHex(hue, s, v) {
  const f = (n) => { const k = (n + hue / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
  return '#' + [f(5), f(3), f(1)].map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join('');
}
export function hexToHsv(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
  let hue = 0;
  if (d) hue = ((max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60 + 360) % 360;
  return [hue, max ? d / max : 0, max];
}

/** Farbwähler zum Einbetten in ein Menü: Feld (Sättigung/Helligkeit), Farbton, Hex. onPick(hex) beim Bestätigen */
export function colorPicker(initial, onPick, okLabel = 'Hinzufügen') {
  let [hue, s, v] = hexToHsv(/^#[0-9a-f]{6}$/i.test(initial) ? initial : '#000000');
  const W = 220, H = 130;
  const sv = h('canvas.cp-sv', { width: W, height: H });
  const dot = h('i.cp-dot');
  const hueIn = h('input.cp-hue', { type: 'range', min: 0, max: 359, value: Math.round(hue), title: 'Farbton' });
  const hex = h('input.mini.cp-hex', { value: '', maxlength: 7, spellcheck: false, title: 'Hex-Code, z. B. #1971c2' });
  const prev = h('span.cp-prev');
  const cur = () => hsvToHex(hue, s, v);
  const draw = (fromHex) => {
    const g = sv.getContext('2d');
    g.fillStyle = hsvToHex(hue, 1, 1); g.fillRect(0, 0, W, H);
    const wh = g.createLinearGradient(0, 0, W, 0); wh.addColorStop(0, '#fff'); wh.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = wh; g.fillRect(0, 0, W, H);
    const bk = g.createLinearGradient(0, 0, 0, H); bk.addColorStop(0, 'rgba(0,0,0,0)'); bk.addColorStop(1, '#000');
    g.fillStyle = bk; g.fillRect(0, 0, W, H);
    Object.assign(dot.style, { left: s * 100 + '%', top: (1 - v) * 100 + '%' });
    prev.style.background = cur();
    if (!fromHex) hex.value = cur();
  };
  const pick = (e) => {
    const r = sv.getBoundingClientRect();
    s = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    v = 1 - Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
    draw();
  };
  sv.onpointerdown = (e) => { sv.setPointerCapture(e.pointerId); pick(e); sv.onpointermove = pick; };
  sv.onpointerup = sv.onpointercancel = () => { sv.onpointermove = null; };
  hueIn.oninput = () => { hue = +hueIn.value; draw(); };
  const ok = () => onPick(cur());
  hex.oninput = () => {
    const t = hex.value.trim().replace(/^#?/, '#');
    if (/^#[0-9a-f]{6}$/i.test(t)) { [hue, s, v] = hexToHsv(t); hueIn.value = Math.round(hue); draw(true); }
  };
  hex.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') ok(); };
  const el = h('div.cp', {}, h('div.cp-field', {}, sv, dot), hueIn,
    h('div.cp-row', {}, prev, hex, h('button.btn.primary', { onclick: ok }, okLabel)));
  draw();
  return el;
}

/** Zahlenfeld mit Auswahlliste: eigene Größe tippen oder vorgegebene wählen. liefert {el, input} */
export function numCombo(value, list, onset, title, { min = 1, max = 500 } = {}) {
  const set = (v) => { if (v >= min && v <= max) onset(v); };
  const input = h('input.mini', { type: 'number', min, max, step: 'any', value: value ?? '', title, onchange: () => set(+input.value), onkeydown: (e) => { e.stopPropagation(); if (e.key === 'Enter') input.blur(); } });
  const btn = h('button.combo-btn', { type: 'button', title, onmousedown: (e) => e.preventDefault(), onclick: () => {
    const r = input.getBoundingClientRect();
    menu(r.left, r.bottom + 4, list.map((v) => ({ label: String(v), onclick: () => { input.value = v; set(v); } })));
  } }, '▾');
  return { el: h('span.combo', {}, input, btn), input };
}

/** Tastendruck als Text, z. B. „Strg+Umschalt+S“ ('' bei reiner Umschalttaste) */
export function keyCombo(e) {
  let k = e.key;
  if (['Control', 'Shift', 'Alt', 'Meta', 'AltGraph', 'Dead'].includes(k)) return '';
  if (k === ' ') k = 'Leertaste';
  const letter = k.length === 1 && k.toLowerCase() !== k.toUpperCase();
  if (letter) k = k.toUpperCase();
  return (e.ctrlKey || e.metaKey ? 'Strg+' : '') + (e.altKey ? 'Alt+' : '') + (e.shiftKey && (letter || k.length > 1) ? 'Umschalt+' : '') + k;
}

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const debounce = (fn, ms) => {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
};

export function escapeHtml(s) {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

/* ---- Affine Matrizen [a,b,c,d,e,f] (wie PDF) ---- */
export const mApply = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
/** P nach Q: zuerst Q, dann P */
export const mMul = (p, q) => [
  p[0] * q[0] + p[2] * q[1], p[1] * q[0] + p[3] * q[1],
  p[0] * q[2] + p[2] * q[3], p[1] * q[2] + p[3] * q[3],
  p[0] * q[4] + p[2] * q[5] + p[4], p[1] * q[4] + p[3] * q[5] + p[5],
];
export function mInv(m) {
  const det = m[0] * m[3] - m[1] * m[2];
  return [m[3] / det, -m[1] / det, -m[2] / det, m[0] / det, (m[2] * m[5] - m[3] * m[4]) / det, (m[1] * m[4] - m[0] * m[5]) / det];
}
/** Nachbau der PDF.js-Viewport-Transformation (Skalierung 1). view=[x0,y0,x1,y1] */
export function viewportTransform(view, rotation) {
  const [x0, y0, x1, y1] = view;
  const cx = (x1 + x0) / 2, cy = (y1 + y0) / 2;
  let A, B, C, D;
  switch (((rotation % 360) + 360) % 360) {
    case 180: A = -1; B = 0; C = 0; D = 1; break;
    case 90: A = 0; B = 1; C = 1; D = 0; break;
    case 270: A = 0; B = -1; C = -1; D = 0; break;
    default: A = 1; B = 0; C = 0; D = -1;
  }
  let ox, oy, w, hh;
  if (A === 0) { ox = Math.abs(cy - y0); oy = Math.abs(cx - x0); w = Math.abs(y1 - y0); hh = Math.abs(x1 - x0); }
  else { ox = Math.abs(cx - x0); oy = Math.abs(cy - y0); w = Math.abs(x1 - x0); hh = Math.abs(y1 - y0); }
  return { transform: [A, B, C, D, ox - A * cx - C * cy, oy - B * cx - D * cy], width: w, height: hh };
}

/* ---- kleine IndexedDB für große Dinge (Hintergrundbild) ---- */
let dbp;
function db() {
  dbp ??= new Promise((res, rej) => {
    const r = indexedDB.open('inkora', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
export async function idbGet(k) {
  const d = await db();
  return new Promise((res) => {
    const r = d.transaction('kv').objectStore('kv').get(k);
    r.onsuccess = () => res(r.result);
    r.onerror = () => res(undefined);
  });
}
export async function idbSet(k, v) {
  const d = await db();
  return new Promise((res) => {
    const t = d.transaction('kv', 'readwrite');
    t.objectStore('kv').put(v, k);
    t.oncomplete = res;
    t.onerror = res;
  });
}

/** Seitenverhältnis gesperrt? Eigene Wahl je Element, sonst der Standard aus den Einstellungen */
export const ratioLocked = (sel, settings) => sel.length > 0 && sel.every((a) => a.lockRatio ?? settings.lockRatio);
