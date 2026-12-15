// Grammatik & Stil mit Satzkontext über LanguageTool – nur wenn eingeschaltet (Einstellungen → Text).
// Dann geht der Text des gerade bearbeiteten Textfelds an api.languagetool.org (Server in der EU).
// Unterstreichung über die CSS Custom Highlight API: das DOM des Textfelds bleibt unverändert.
import { menu } from './util.js';

const API = 'https://api.languagetool.org/v2/check';
const canPaint = typeof Highlight !== 'undefined' && !!CSS.highlights;
let state = null; // { el, off: AbortController, req, timer, matches, text, ignored }

/** Text des Felds mit Zeilenumbrüchen an Blockgrenzen + Liste der Textknoten mit Startposition */
function textMap(el) {
  const nodes = []; let text = '';
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    if (n.nodeType === 1) { if (/^(DIV|P|LI|BR|TR|TD|TH|H\d)$/.test(n.tagName) && text && !text.endsWith('\n')) text += '\n'; continue; }
    nodes.push({ n, start: text.length });
    text += n.nodeValue;
  }
  return { text, nodes };
}

function pointAt(map, off) {
  for (let i = map.nodes.length - 1; i >= 0; i--) {
    const { n, start } = map.nodes[i];
    if (off >= start) return [n, Math.min(off - start, n.nodeValue.length)];
  }
  return null;
}

function rangeOf(map, m) {
  const a = pointAt(map, m.offset), b = pointAt(map, m.offset + m.length);
  if (!a || !b) return null;
  const r = document.createRange();
  r.setStart(...a); r.setEnd(...b);
  return r;
}

function clear() { if (canPaint) { CSS.highlights.delete('lt-spell'); CSS.highlights.delete('lt-gram'); } }

function paint() {
  clear();
  if (!state || !canPaint) return;
  const map = textMap(state.el);
  if (map.text !== state.text) return; // inzwischen weitergetippt
  const spell = [], gram = [];
  for (const m of state.matches) {
    const r = rangeOf(map, m);
    if (r) (m.rule?.issueType === 'misspelling' ? spell : gram).push(r);
  }
  CSS.highlights.set('lt-spell', new Highlight(...spell));
  CSS.highlights.set('lt-gram', new Highlight(...gram));
}

async function check() {
  const s = state;
  if (!s) return;
  if (!s.settings.grammar) { s.matches = []; clear(); return; } // ausgeschaltet → sofort nichts mehr senden
  const { text } = textMap(s.el);
  if (!text.trim()) { s.matches = []; clear(); return; }
  s.req?.abort();
  s.req = new AbortController();
  try {
    const body = new URLSearchParams({ text, language: 'auto', preferredVariants: 'de-DE,en-US' });
    const res = await fetch(API, { method: 'POST', body, signal: s.req.signal });
    if (!res.ok) return; // z. B. Limit des kostenlosen Dienstes erreicht – dann eben ohne Prüfung
    const data = await res.json();
    if (state !== s) return;
    s.text = text;
    s.matches = (data.matches || []).filter((m) => !s.ignored.has(text.substr(m.offset, m.length) + '|' + m.rule?.id));
    paint();
  } catch { /* offline oder abgebrochen */ }
}

function onMenu(e) {
  const s = state;
  if (!s?.matches.length) return;
  let pos = document.caretPositionFromPoint?.(e.clientX, e.clientY);
  if (!pos && document.caretRangeFromPoint) { const r = document.caretRangeFromPoint(e.clientX, e.clientY); if (r) pos = { offsetNode: r.startContainer, offset: r.startOffset }; }
  const map = textMap(s.el);
  if (!pos || map.text !== s.text) return;
  const node = map.nodes.find((q) => q.n === pos.offsetNode);
  if (!node) return;
  const off = node.start + pos.offset;
  const m = s.matches.find((q) => off >= q.offset && off <= q.offset + q.length);
  if (!m) return; // kein Fund hier → normales Menü (System-Rechtschreibung)
  e.preventDefault();
  e.stopPropagation();
  const replace = (v) => {
    const r = rangeOf(map, m);
    if (!r) return;
    const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
    document.execCommand('insertText', false, v); // bleibt mit Strg+Z rückgängig machbar
  };
  menu(e.clientX, e.clientY, [
    { label: m.shortMessage || m.message, disabled: true },
    ...(m.replacements || []).slice(0, 6).map((r) => ({ label: r.value || '(löschen)', icon: 'Check', onclick: () => replace(r.value) })),
    '-',
    { label: 'Ignorieren', icon: 'EyeOff', onclick: () => { s.ignored.add(map.text.substr(m.offset, m.length) + '|' + m.rule?.id); s.matches = s.matches.filter((q) => q !== m); paint(); } },
  ]);
}

/** Textfeld wird bearbeitet → prüfen (verzögert nach dem Tippen) */
export function attachGrammar(el, settings) {
  detachGrammar();
  const off = new AbortController();
  state = { el, settings, off, matches: [], text: '', ignored: new Set() };
  const later = () => { clear(); clearTimeout(state.timer); state.timer = setTimeout(check, 1200); };
  el.addEventListener('input', later, { signal: off.signal });
  el.addEventListener('contextmenu', onMenu, { signal: off.signal, capture: true });
  check();
}

export function detachGrammar() {
  if (!state) return;
  clearTimeout(state.timer);
  state.req?.abort();
  state.off.abort();
  state = null;
  clear();
}
