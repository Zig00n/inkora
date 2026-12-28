// Rendert HTML-Textfelder (inkl. Tabellen/Listen) als Bild – für PDF-Export, Druck und Miniaturen.

import { inert } from './sicher.js';

/** Absatzformate der Textfelder – Bildschirm (main.js) und Export nutzen dieselben Regeln */
export const BLOCK_CSS = `
.tb h1{font-size:1.7em;margin:.1em 0;font-weight:600}.tb h2{font-size:1.35em;margin:.1em 0;font-weight:600}
.tb h3{font-size:1.17em;margin:.1em 0;font-weight:600}.tb h4{font-size:1.05em;margin:.1em 0;font-weight:700}
.tb h5{font-size:1em;margin:.1em 0;font-weight:600;font-style:italic}.tb h6{font-size:.85em;margin:.1em 0;font-weight:700;letter-spacing:.06em;text-transform:uppercase}
.tb h1.title{font-size:2.4em;font-weight:700;line-height:1.15}.tb h2.sub{font-size:1.3em;font-weight:400;color:#667085}
.tb h2.line{border-bottom:2px solid currentColor;padding-bottom:.1em}.tb h2.bar{background:#7c5cff;color:#fff;padding:.15em .5em;border-radius:4px}
.tb h2.side{border-left:5px solid #7c5cff;padding-left:.45em}
.tb blockquote{margin:.2em 0;padding:.1em .8em;border-left:3px solid #9aa0ad;color:#555;font-style:italic}
.tb blockquote.hint{font-style:normal;color:#1f2330;background:#eef6ff;border-left:4px solid #1971c2;padding:.4em .8em}
.tb blockquote.warn{font-style:normal;color:#1f2330;background:#fff4e0;border-left:4px solid #f08c00;padding:.4em .8em}
.tb pre{margin:.2em 0;padding:.3em .6em;background:#f1f3f5;border-radius:4px;font-family:Consolas,Menlo,monospace;font-size:.92em;white-space:pre-wrap}
.tb math{font-family:"Cambria Math","STIX Two Math",math}`;

const TB_CSS = BLOCK_CSS + `
.tb{box-sizing:border-box;padding:4px 6px;font-family:Calibri,"Segoe UI",sans-serif;font-size:14px;line-height:1.35;color:#111;white-space:pre-wrap;tab-size:4;word-wrap:break-word;border:1px solid transparent;border-radius:3px}
.tb p{margin:0}
.tb ul,.tb ol{margin:0;padding-left:1.6em}.tb table{border-collapse:collapse;margin:4px 0}
.tb td,.tb th{border:1px solid #9aa0ad;padding:3px 6px;min-width:48px;vertical-align:top}
.tb ul.todo{list-style:none;padding-left:1.5em}.tb ul.todo>li{position:relative}
.tb ul.todo>li::before{content:"";position:absolute;left:-1.35em;top:.25em;width:.85em;height:.85em;border:1.5px solid #7a8090;border-radius:3px;background:#fff;box-sizing:border-box}
.tb ul.todo>li.done::before{background:#7c5cff;border-color:#7c5cff}
.tb ul.todo>li.done::after{content:"";position:absolute;left:-1.1em;top:.33em;width:.3em;height:.5em;border:solid #fff;border-width:0 2px 2px 0;transform:rotate(45deg)}
.tb ul.todo>li.done{color:#888;text-decoration:line-through}`;

export function textBoxStyle(a) {
  const s = { left: a.x + 'px', top: a.y + 'px', width: a.w + 'px' };
  if (a.bg) s.backgroundColor = a.bg;
  if (a.border) s.borderColor = a.border;
  if (a.font) s.fontFamily = a.font;
  if (a.size) s.fontSize = a.size + 'px';
  if (a.fg) s.color = a.fg;
  return s;
}

let probe;
const measured = new Map();
/** Tatsächlicher Platzbedarf eines Textfelds (Tabellen und lange Wörter ragen über die eingestellte Breite hinaus)
 *  und die Lage jeder Zeile ([oben, unten, rechts], relativ zum Feld). Gemessen mit genau den Regeln des Exports */
export function textMetrics(a) {
  const key = [a.w, a.h, a.font, a.size, a.html].join('|');
  if (measured.has(key)) return measured.get(key);
  if (!probe) {
    const host = document.createElement('div');
    host.style.cssText = 'all:initial;position:fixed;left:-99999px;top:0;visibility:hidden;pointer-events:none';
    host.attachShadow({ mode: 'open' }).innerHTML = `<style>${TB_CSS}</style><div class="tb"></div>`;
    document.body.append(host);
    probe = host.shadowRoot.lastChild;
  }
  probe.innerHTML = a.html || '';
  Object.assign(probe.style, { width: Math.ceil(a.w) + 'px', fontFamily: a.font || '', fontSize: a.size ? a.size + 'px' : '' });
  const r0 = probe.getBoundingClientRect(), range = document.createRange();
  range.selectNodeContents(probe);
  const lines = [];
  for (const r of [...range.getClientRects()].filter((r) => r.height && r.height < (a.size || 14) * 4 + 20).sort((p, q) => p.top - q.top)) {
    const l = lines[lines.length - 1], t = r.top - r0.top, e = r.bottom - r0.top, x = r.right - r0.left;
    if (l && t < l[1] - 2) { l[1] = Math.max(l[1], e); l[2] = Math.max(l[2], x); } else lines.push([t, e, x]);
  }
  const m = { w: Math.max(Math.ceil(a.w), probe.scrollWidth + 2), h: Math.max(Math.ceil(a.h || 0), Math.ceil(r0.height)), lines };
  probe.innerHTML = '';
  if (measured.size > 400) measured.clear();
  measured.set(key, m);
  return m;
}

/** Liefert ein geladenes <img> mit dem gerenderten Textfeld in Auflösung "scale". */
export function rasterizeTextBox(a, scale) {
  return new Promise((resolve) => {
    const m = textMetrics(a), w = m.w, h = Math.max(Math.ceil((a.h || 30) * 1.1 + 8), m.h + 4);
    const div = inert.createElement('div'); // nur zum Umwandeln in Text
    div.className = 'tb';
    div.innerHTML = a.html || '';
    div.style.width = Math.ceil(a.w) + 'px';
    if (a.bg) div.style.backgroundColor = a.bg;
    if (a.border) div.style.borderColor = a.border;
    if (a.font) div.style.fontFamily = a.font;
    if (a.size) div.style.fontSize = a.size + 'px';
    if (a.fg) div.style.color = a.fg;
    div.style.transform = `scale(${scale})`;
    div.style.transformOrigin = '0 0';
    const xhtml = new XMLSerializer().serializeToString(div);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w * scale}" height="${h * scale}"><foreignObject x="0" y="0" width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml"><style>${TB_CSS}</style>${xhtml}</div></foreignObject></svg>`;
    const img = new Image();
    img.onload = () => resolve({ img, w, h });
    img.onerror = () => resolve(null);
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  });
}

export function drawNoteIcon(ctx, a) {
  ctx.save();
  ctx.fillStyle = a.color || '#ffd43b';
  ctx.shadowColor = 'rgba(0,0,0,.3)';
  ctx.shadowBlur = 2;
  ctx.beginPath();
  ctx.roundRect(a.x, a.y, 22, 22, [4, 4, 4, 0]);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = 'rgba(0,0,0,.5)';
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(a.x + 5, a.y + 7 + i * 4);
    ctx.lineTo(a.x + 17 - (i === 2 ? 5 : 0), a.y + 7 + i * 4);
    ctx.stroke();
  }
  ctx.restore();
}

/** Zeichnet Textfelder und Notizen auf ctx (ctx bereits auf Seiteneinheiten skaliert). */
export async function drawObjects(ctx, page, scale, clip = null) {
  for (const a of page.annots) {
    if (clip && a.type === 'text') { const m = textMetrics(a); if (a.x > clip.x + clip.w || a.y > clip.y + clip.h || a.x + m.w < clip.x || a.y + m.h + 40 < clip.y) continue; }
    if (a.type === 'text') {
      const r = await rasterizeTextBox(a, scale);
      if (r) ctx.drawImage(r.img, a.x, a.y, r.w, r.h);
    } else if (a.type === 'note') drawNoteIcon(ctx, a);
  }
}
