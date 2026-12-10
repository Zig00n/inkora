// Rendert HTML-Textfelder (inkl. Tabellen/Listen) als Bild – für PDF-Export, Druck und Miniaturen.

const TB_CSS = `
.tb{box-sizing:border-box;padding:4px 6px;font-family:Calibri,"Segoe UI",sans-serif;font-size:14px;line-height:1.35;color:#111;white-space:pre-wrap;tab-size:4;word-wrap:break-word;border:1px solid transparent;border-radius:3px}
.tb p{margin:0}.tb h1{font-size:1.7em;margin:.1em 0;font-weight:600}.tb h2{font-size:1.35em;margin:.1em 0;font-weight:600}
.tb ul,.tb ol{margin:0;padding-left:1.6em}.tb table{border-collapse:collapse;margin:4px 0}
.tb td,.tb th{border:1px solid #9aa0ad;padding:3px 6px;min-width:48px;vertical-align:top}
.tb ul.todo{list-style:none;padding-left:1.5em}.tb ul.todo>li{position:relative}
.tb ul.todo>li::before{content:"";position:absolute;left:-1.35em;top:.25em;width:.85em;height:.85em;border:1.5px solid #7a8090;border-radius:3px;background:#fff;box-sizing:border-box}
.tb ul.todo>li.done::before{background:#7c5cff;border-color:#7c5cff}
.tb ul.todo>li.done::after{content:"";position:absolute;left:-1.1em;top:.33em;width:.3em;height:.5em;border:solid #fff;border-width:0 2px 2px 0;transform:rotate(45deg)}
.tb ul.todo>li.done{color:#888;text-decoration:line-through}`;

export function textBoxStyle(a) {
  const s = { left: a.x + 'px', top: a.y + 'px', width: a.w + 'px' };
  if (a.bg) s.background = a.bg;
  if (a.border) s.borderColor = a.border;
  if (a.font) s.fontFamily = a.font;
  if (a.size) s.fontSize = a.size + 'px';
  if (a.fg) s.color = a.fg;
  return s;
}

/** Liefert ein geladenes <img> mit dem gerenderten Textfeld in Auflösung "scale". */
export function rasterizeTextBox(a, scale) {
  return new Promise((resolve) => {
    const w = Math.ceil(a.w), h = Math.ceil((a.h || 30) * 1.1 + 8);
    const div = document.createElement('div');
    div.className = 'tb';
    div.innerHTML = a.html || '';
    div.style.width = w + 'px';
    if (a.bg) div.style.background = a.bg;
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
export async function drawObjects(ctx, page, scale) {
  for (const a of page.annots) {
    if (a.type === 'text') {
      const r = await rasterizeTextBox(a, scale);
      if (r) ctx.drawImage(r.img, a.x, a.y, r.w, r.h);
    } else if (a.type === 'note') drawNoteIcon(ctx, a);
  }
}
