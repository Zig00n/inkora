// Eigene Mauszeiger je Werkzeug-Gruppe (Einstellungen → Cursor).
export const CURSOR_KINDS = { auto: 'Standard', cross: 'Fadenkreuz', dot: 'Punkt in Werkzeugfarbe', ring: 'Kreis in Strichbreite', pen: 'Stift-Symbol', plus: 'Dickes Kreuz', arrow: 'Pfeil', none: 'Unsichtbar' };
export const CURSOR_GROUPS = {
  pen: { label: 'Stift & Textmarker', tools: ['pen', 'highlighter'], def: 'crosshair' },
  eraser: { label: 'Radierer', tools: ['eraser'], def: 'none' }, // Standard: eigener Kreis (input.js)
  shapes: { label: 'Linien, Formen, Füllen & Stempel', tools: ['line', 'arrow', 'rect', 'ellipse', 'polygon', 'measure', 'stamp', 'note', 'fill'], def: 'crosshair' },
  select: { label: 'Auswählen & Lasso', tools: ['select', 'lasso', 'snapshot'], def: '' },
  text: { label: 'Text', tools: ['text', 'textmark', 'textselect'], def: 'text' },
};

const cache = new Map();
/** PNG statt SVG: Safari/WebKit (macOS) kann keine SVG-Zeiger */
function png(kind, color, size) {
  const key = kind + color + Math.round(size);
  if (cache.has(key)) return cache.get(key);
  const s = kind === 'ring' ? Math.max(8, Math.min(120, Math.round(size) + 4)) : 32;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d'), m = s / 2;
  let hot = [Math.floor(m), Math.floor(m)];
  const two = (draw, w) => { for (const [col, lw] of [['#fff', w + 2], [color, w]]) { g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); draw(); g.stroke(); } };
  if (kind === 'dot') {
    g.fillStyle = color; g.strokeStyle = '#fff'; g.lineWidth = 1.5;
    g.beginPath(); g.arc(m, m, 4, 0, 7); g.fill(); g.stroke();
  } else if (kind === 'ring') two(() => g.arc(m, m, m - 2.5, 0, 7), 1.2);
  else if (kind === 'plus') two(() => { g.moveTo(m, 5); g.lineTo(m, s - 5); g.moveTo(5, m); g.lineTo(s - 5, m); }, 2.5);
  else { // Stift-Symbol, Spitze unten links
    hot = [2, 30];
    g.lineJoin = 'round'; g.fillStyle = color; g.strokeStyle = '#fff'; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(2, 30); g.lineTo(5, 21); g.lineTo(22, 4); g.lineTo(28, 10); g.lineTo(11, 27); g.closePath(); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(5, 21); g.lineTo(11, 27); g.stroke();
  }
  const css = `url(${c.toDataURL()}) ${hot[0]} ${hot[1]}, crosshair`;
  if (cache.size > 60) cache.clear();
  cache.set(key, css);
  return css;
}

/** CSS-Cursor für ein Werkzeug ('' = Standard des Programms) */
export function cursorFor(tool, opts, settings, scale) {
  const e = Object.entries(CURSOR_GROUPS).find(([, g]) => g.tools.includes(tool));
  if (!e) return '';
  const kind = settings.cursors?.[e[0]] || 'auto';
  if (kind === 'auto') return e[1].def;
  if (kind === 'none') return 'none';
  if (kind === 'arrow') return 'default';
  if (kind === 'cross') return 'crosshair';
  return png(kind, opts?.color || '#333333', (opts?.width || 4) * scale);
}
