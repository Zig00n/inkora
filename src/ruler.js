// Lineal, Geodreieck und Kreis: liegen über der Seite, lassen sich verschieben und drehen; Striche nahe einer Kante folgen ihr
// (Lineal/Geodreieck: gerade Linie, Kreis: Bogen).
import { h, iconBtn } from './util.js';

const WIDE = 84, SNAP = 26, BAND = 18, MIN_LEN = 160, MAX_LEN = 4000; // px
const TRI_MAX = 400, R_MAX = 400; // mm
// Kleinste Größe auf dem Bildschirm (px): je stärker der Zoom, desto kleiner in echten mm
const TRI_MIN_PX = 200, R_MIN_PX = 36, SMALL_PX = 320;
const KINDS = { ruler: ['PencilRuler', 'Lineal'], tri: ['Triangle', 'Geodreieck'], circle: ['Circle', 'Kreis'] };
const FILL = 'rgba(255, 246, 214, .72)';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class Ruler {
  constructor(app) {
    this.app = app;
    this.on = false;
    this.angle = 0;
    this.kind = KINDS[app.settings.rulerKind] ? app.settings.rulerKind : 'ruler';
    this.len = clamp(+app.settings.rulerLen || 640, MIN_LEN, MAX_LEN);
    this.rMm = clamp(+app.settings.rulerRadius || 40, 1, R_MAX);
    this.triMm = clamp(+app.settings.rulerTri || 160, 5, TRI_MAX); // lange Kante des Geodreiecks
    this.canvas = h('canvas');
    this.label = h('button.ruler-angle', { title: 'Winkel – Klick: waagrecht/senkrecht', onclick: () => { if (this.kind !== 'circle') this.turn(this.angle % 90 ? Math.round(this.angle / 90) * 90 - this.angle : 90); } });
    this.grip = h('div.ruler-grip', { title: 'Drehen' }, '⟳');
    this.body = h('div.ruler-body', { title: 'Ziehen = verschieben · Mausrad = drehen (Umschalt = 15°)' });
    this.ends = [-1, 1].map((side) => Object.assign(h('div.ruler-end.' + (side < 0 ? 'start' : 'stop'), { title: 'Ziehen: Länge ändern' }), { side }));
    this.radiusGrip = h('div.ruler-radius', { title: 'Ziehen: Größe ändern' });
    this.kindBtns = Object.entries(KINDS).map(([k, [ic, t]]) => Object.assign(iconBtn(ic, t, () => this.setKind(k), { small: true }), { kind: k }));
    this.el = h('div.ruler', { hidden: true }, this.canvas, this.body, ...this.ends, this.radiusGrip, this.label, this.grip,
      h('div.ruler-kinds', {}, ...this.kindBtns),
      h('div.ruler-close', {}, iconBtn('X', 'Lineal ausblenden', () => app.toggleRuler(), { small: true })));
    app.workspace.append(this.el);
    this.bind();
  }

  get mm() { return ((this.app.viewer?.scale || 1) * 72) / 25.4; } // Bildschirm-px je Seiten-mm
  get R() { return this.rMm * this.mm; }
  get rMin() { return Math.max(1, R_MIN_PX / this.mm); }
  get triMin() { return Math.max(5, TRI_MIN_PX / this.mm); }

  /** Größe des Kastens (px): Lineal len × WIDE, Geodreieck Kante × halbe Kante, Kreis Durchmesser */
  size() {
    if (this.kind === 'tri') { const L = this.triMm * this.mm; return [L, L / 2]; }
    if (this.kind === 'circle') return [2 * this.R, 2 * this.R];
    return [this.len, WIDE];
  }

  toggle() {
    this.on = !this.on;
    this.el.hidden = !this.on;
    if (this.on && this.x == null) { const r = this.app.workspace.getBoundingClientRect(); this.x = r.width / 2; this.y = r.height / 2; }
    this.update();
  }

  setKind(k) {
    this.kind = k;
    this.app.settings.rulerKind = k;
    this.app.saveSettings();
    this.drawn = null;
    this.update();
  }

  turn(d) { this.angle = (this.angle + d + 360) % 360; this.update(); }

  update() {
    if (!this.on) return;
    const [w, hh] = this.size();
    this.el.className = 'ruler k-' + this.kind + (Math.max(w, hh) < SMALL_PX ? ' small' : '');
    Object.assign(this.el.style, { width: w + 'px', height: hh + 'px', transform: `translate(${this.x - w / 2}px, ${this.y - hh / 2}px) rotate(${this.angle}deg)` });
    for (const b of this.kindBtns) b.classList.toggle('active', b.kind === this.kind);
    this.label.textContent = this.kind === 'circle' ? `r = ${(this.rMm / 10).toFixed(1).replace('.', ',')} cm` : Math.round(this.angle % 180) + '°';
    this.label.title = this.kind === 'circle' ? 'Radius – am Griff rechts ziehen oder Mausrad' : 'Winkel – Klick: waagrecht/senkrecht';
    // Geodreieck: verschiebbar ist nur das Innere, der Rand bleibt für den Stift frei
    this.body.style.clipPath = this.kind === 'tri' ? this.triClip(w, hh) : '';
    this.draw(w, hh);
  }

  /** Inneres Dreieck (um BAND px eingerückt) als clip-path */
  triClip(w, hh) {
    const r = (w * (Math.SQRT2 - 1)) / 2, ix = w / 2, iy = hh - r, f = Math.max(0.05, (r - BAND) / r); // Inkreis
    const pts = [[0, hh], [w, hh], [w / 2, 0]].map(([x, y]) => `${(ix + (x - ix) * f).toFixed(1)}px ${(iy + (y - iy) * f).toFixed(1)}px`);
    return `polygon(${pts.join(', ')})`;
  }

  /** Skala in echten Seiten-Millimetern (folgt dem Zoom) */
  draw(w, hh) {
    const mm = this.mm, key = [this.kind, mm, w, hh].join();
    if (this.drawn === key) return;
    this.drawn = key;
    const d = devicePixelRatio || 1, c = this.canvas;
    c.width = w * d; c.height = hh * d;
    const ctx = c.getContext('2d');
    ctx.scale(d, d);
    ctx.strokeStyle = ctx.fillStyle = '#333';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'center';
    const step = mm < 0.8 ? 10 : mm < 2.5 ? 5 : 1;
    const tick = (i) => (i % 10 === 0 ? 14 : i % 5 === 0 ? 10 : 6);
    const label = (i) => i % 10 === 0 && (mm > 1.6 || i % 50 === 0);
    if (this.kind === 'ruler') {
      ctx.beginPath();
      for (let i = 0; i * mm < w - 8; i += step) {
        const x = 4 + i * mm, l = tick(i);
        for (const [y, s] of [[0, 1], [hh, -1]]) { ctx.moveTo(x, y); ctx.lineTo(x, y + s * l); }
        if (label(i)) { ctx.fillText(i / 10, x + (i ? 0 : 3), 25); ctx.fillText(i / 10, x + (i ? 0 : 3), hh - 18); }
      }
      ctx.stroke();
      return;
    }
    if (this.kind === 'tri') {
      ctx.fillStyle = FILL;
      ctx.beginPath(); ctx.moveTo(0, hh); ctx.lineTo(w, hh); ctx.lineTo(w / 2, 0); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(0, 0, 0, .35)'; ctx.stroke();
      ctx.strokeStyle = ctx.fillStyle = '#333';
      // mm-Skala an der langen Kante, von der Mitte aus nach beiden Seiten
      ctx.beginPath();
      for (let i = 0; i * mm < w / 2 - 6; i += step) {
        for (const s of i ? [-1, 1] : [1]) {
          const x = w / 2 + s * i * mm, l = Math.min(tick(i), hh - Math.abs(x - w / 2) - 2);
          ctx.moveTo(x, hh); ctx.lineTo(x, hh - l);
          if (label(i) && i) ctx.fillText(i / 10, x, hh - 18);
        }
      }
      ctx.stroke();
      // Winkelmesser: Halbkreis um die Mitte der langen Kante
      const cx = w / 2, cy = hh, rp = hh * 0.62;
      ctx.beginPath(); ctx.arc(cx, cy, rp, Math.PI, 0); ctx.stroke();
      ctx.beginPath();
      for (let g = 0; g <= 180; g++) {
        const l = g % 10 === 0 ? 12 : g % 5 === 0 ? 8 : 4, t = Math.PI - (g * Math.PI) / 180;
        ctx.moveTo(cx + Math.cos(t) * rp, cy - Math.sin(t) * rp);
        ctx.lineTo(cx + Math.cos(t) * (rp - l), cy - Math.sin(t) * (rp - l));
        if (g % (rp > 200 ? 10 : 30) === 0 && g && g < 180 && rp > 60) ctx.fillText(g, cx + Math.cos(t) * (rp - 22), cy - Math.sin(t) * (rp - 22) + 3);
      }
      ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx, cy - rp); ctx.stroke(); // 90°-Linie
      return;
    }
    // Kreis: Rand, Mittelpunkt, Radius-Skala nach rechts
    const R = w / 2;
    ctx.fillStyle = FILL;
    ctx.beginPath(); ctx.arc(R, R, R - 0.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(0, 0, 0, .35)'; ctx.stroke();
    ctx.strokeStyle = ctx.fillStyle = '#333';
    ctx.beginPath();
    ctx.moveTo(R - 8, R); ctx.lineTo(R + 8, R); ctx.moveTo(R, R - 8); ctx.lineTo(R, R + 8);
    for (let i = 0; i * mm <= R - 4; i += step) {
      const x = R + i * mm, l = tick(i) / 2;
      ctx.moveTo(x, R - l); ctx.lineTo(x, R + l);
      if (label(i) && i && R > 60) ctx.fillText(i / 10, x, R + 18);
    }
    ctx.stroke();
  }

  /** Kante in der Nähe des Punkts (Bildschirm-px) → Projektion auf diese Kante, sonst null.
   *  Beim Kreis folgt der Strich dem Bogen (curved), sonst einer geraden Kante. */
  edgeNear(cx, cy) {
    if (!this.on) return null;
    const r = this.app.workspace.getBoundingClientRect();
    const t = (this.angle * Math.PI) / 180, ux = Math.cos(t), uy = Math.sin(t);
    const local = (x, y) => { const dx = x - r.left - this.x, dy = y - r.top - this.y; return [dx * ux + dy * uy, -dx * uy + dy * ux]; };
    const screen = (a, b) => [r.left + this.x + a * ux - b * uy, r.top + this.y + a * uy + b * ux];
    const [a, b] = local(cx, cy);
    if (this.kind === 'circle') {
      const R = this.R;
      if (Math.abs(Math.hypot(a, b) - R) > SNAP) return null;
      const f = (x, y) => { const [p, q] = local(x, y), d = Math.hypot(p, q) || 1; return screen((p * R) / d, (q * R) / d); };
      f.curved = true;
      return f;
    }
    const [w, hh] = this.size();
    const segs = this.kind === 'tri'
      ? [[[-w / 2, hh / 2], [w / 2, hh / 2]], [[w / 2, hh / 2], [0, -hh / 2]], [[0, -hh / 2], [-w / 2, hh / 2]]]
      : [[[-w / 2, -hh / 2], [w / 2, -hh / 2]], [[-w / 2, hh / 2], [w / 2, hh / 2]]];
    const param = ([p0, p1], p, q) => { const vx = p1[0] - p0[0], vy = p1[1] - p0[1]; return ((p - p0[0]) * vx + (q - p0[1]) * vy) / (vx * vx + vy * vy); };
    let best = null, bd = SNAP;
    for (const s of segs) {
      const u = param(s, a, b), L = Math.hypot(s[1][0] - s[0][0], s[1][1] - s[0][1]);
      if (u < -10 / L || u > 1 + 10 / L) continue;
      const k = clamp(u, 0, 1), d = Math.hypot(a - (s[0][0] + k * (s[1][0] - s[0][0])), b - (s[0][1] + k * (s[1][1] - s[0][1])));
      if (d < bd) { bd = d; best = s; }
    }
    if (!best) return null;
    return (x, y) => {
      const k = clamp(param(best, ...local(x, y)), 0, 1);
      return screen(best[0][0] + k * (best[1][0] - best[0][0]), best[0][1] + k * (best[1][1] - best[0][1]));
    };
  }

  bind() {
    const touches = new Map();
    this.body.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      this.body.setPointerCapture(e.pointerId);
      touches.set(e.pointerId, [e.clientX, e.clientY]);
    });
    this.body.addEventListener('pointermove', (e) => {
      const p = touches.get(e.pointerId);
      if (!p) return;
      const other = [...touches].find(([id]) => id !== e.pointerId)?.[1];
      const now = [e.clientX, e.clientY];
      if (other && this.kind !== 'circle') { // zwei Finger: drehen
        const ang = (q) => Math.atan2(q[1] - other[1], q[0] - other[0]);
        this.angle = (this.angle + ((ang(now) - ang(p)) * 180) / Math.PI + 360) % 360;
      }
      const f = touches.size > 1 ? 0.5 : 1;
      this.x += (now[0] - p[0]) * f; this.y += (now[1] - p[1]) * f;
      touches.set(e.pointerId, now);
      this.update();
    });
    const end = (e) => touches.delete(e.pointerId);
    this.body.addEventListener('pointerup', end);
    this.body.addEventListener('pointercancel', end);
    this.el.addEventListener('wheel', (e) => {
      e.preventDefault(); e.stopPropagation();
      const s = Math.sign(e.deltaY || e.deltaX);
      if (this.kind === 'circle') { this.rMm = clamp(this.rMm - s * (e.shiftKey ? 10 : 1), this.rMin, R_MAX); this.app.settings.rulerRadius = this.rMm; this.app.saveSettings(); this.update(); }
      else this.turn(s * (e.shiftKey ? 15 : 1));
    }, { passive: false });
    for (const end of this.ends) end.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      end.setPointerCapture(e.pointerId);
      const t = (this.angle * Math.PI) / 180, ux = Math.cos(t), uy = Math.sin(t);
      const x0 = this.x, y0 = this.y, fixed = (-end.side * this.len) / 2; // das andere Ende bleibt liegen
      end.onpointermove = (ev) => {
        const r = this.app.workspace.getBoundingClientRect();
        const a = (ev.clientX - r.left - x0) * ux + (ev.clientY - r.top - y0) * uy; // Position entlang des Lineals
        const len = clamp((a - fixed) * end.side, MIN_LEN, MAX_LEN);
        const mid = fixed + (end.side * len) / 2;
        this.x = x0 + mid * ux; this.y = y0 + mid * uy;
        this.len = len;
        this.update();
      };
      end.onpointerup = end.onpointercancel = () => { end.onpointermove = null; this.app.settings.rulerLen = Math.round(this.len); this.app.saveSettings(); };
    });
    // Kreis: Radius am Griff rechts ziehen, Geodreieck: Größe an der rechten Ecke (Mitte bleibt)
    this.radiusGrip.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      this.radiusGrip.setPointerCapture(e.pointerId);
      this.radiusGrip.onpointermove = (ev) => {
        const r = this.app.workspace.getBoundingClientRect();
        const d = Math.hypot(ev.clientX - r.left - this.x, ev.clientY - r.top - this.y) / this.mm;
        if (this.kind === 'tri') this.triMm = clamp(Math.round(d / Math.hypot(0.5, 0.25)), this.triMin, TRI_MAX); // Ecke liegt √(½²+¼²)·L von der Mitte
        else this.rMm = clamp(Math.round(d * 10) / 10, this.rMin, R_MAX);
        this.update();
      };
      this.radiusGrip.onpointerup = this.radiusGrip.onpointercancel = () => { this.radiusGrip.onpointermove = null; this.app.settings.rulerRadius = this.rMm; this.app.settings.rulerTri = this.triMm; this.app.saveSettings(); };
    });
    this.grip.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      this.grip.setPointerCapture(e.pointerId);
      this.grip.onpointermove = (ev) => {
        const r = this.app.workspace.getBoundingClientRect();
        let a = (Math.atan2(ev.clientY - r.top - this.y, ev.clientX - r.left - this.x) * 180) / Math.PI;
        const near = Math.round(a / 45) * 45;
        if (Math.abs(a - near) < 2) a = near; // rastet bei 45°-Schritten ein
        this.angle = (a + 360) % 360;
        this.update();
      };
      this.grip.onpointerup = this.grip.onpointercancel = () => { this.grip.onpointermove = null; };
    });
  }
}
