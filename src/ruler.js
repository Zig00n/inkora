// Lineal: liegt über der Seite, lässt sich verschieben, drehen und an den Enden lang ziehen; Striche nahe der Kante werden gerade.
import { h, iconBtn } from './util.js';

const WIDE = 84, SNAP = 26, MIN_LEN = 160, MAX_LEN = 4000; // px

export class Ruler {
  constructor(app) {
    this.app = app;
    this.on = false;
    this.angle = 0;
    this.len = Math.max(MIN_LEN, Math.min(MAX_LEN, +app.settings.rulerLen || 640));
    this.canvas = h('canvas');
    this.label = h('button.ruler-angle', { title: 'Winkel – Klick: waagrecht/senkrecht', onclick: () => this.turn(this.angle % 90 ? Math.round(this.angle / 90) * 90 - this.angle : 90) });
    this.grip = h('div.ruler-grip', { title: 'Drehen' }, '⟳');
    this.body = h('div.ruler-body', { title: 'Ziehen = verschieben · Mausrad = drehen (Umschalt = 15°)' });
    this.ends = [-1, 1].map((side) => Object.assign(h('div.ruler-end.' + (side < 0 ? 'start' : 'stop'), { title: 'Ziehen: Länge ändern' }), { side }));
    this.el = h('div.ruler', { hidden: true }, this.canvas, this.body, ...this.ends, this.label, this.grip,
      h('div.ruler-close', {}, iconBtn('X', 'Lineal ausblenden', () => app.toggleRuler(), { small: true })));
    app.workspace.append(this.el);
    this.bind();
  }

  toggle() {
    this.on = !this.on;
    this.el.hidden = !this.on;
    if (this.on && this.x == null) { const r = this.app.workspace.getBoundingClientRect(); this.x = r.width / 2; this.y = r.height / 2; }
    this.update();
  }

  turn(d) { this.angle = (this.angle + d + 360) % 360; this.update(); }

  update() {
    if (!this.on) return;
    this.el.style.width = this.len + 'px';
    this.el.style.transform = `translate(${this.x - this.len / 2}px, ${this.y - WIDE / 2}px) rotate(${this.angle}deg)`;
    this.label.textContent = Math.round(this.angle % 180) + '°';
    this.drawTicks();
  }

  /** Skala in echten Seiten-Millimetern (folgt dem Zoom) */
  drawTicks() {
    const mm = ((this.app.viewer?.scale || 1) * 72) / 25.4;
    if (this.tickMm === mm && this.tickLen === this.len) return;
    this.tickMm = mm; this.tickLen = this.len;
    const d = devicePixelRatio || 1, c = this.canvas;
    c.width = this.len * d; c.height = WIDE * d;
    const ctx = c.getContext('2d');
    ctx.scale(d, d);
    ctx.strokeStyle = ctx.fillStyle = '#333';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'center';
    const step = mm < 0.8 ? 10 : mm < 2.5 ? 5 : 1;
    ctx.beginPath();
    for (let i = 0; i * mm < this.len - 8; i += step) {
      const x = 4 + i * mm, l = i % 10 === 0 ? 14 : i % 5 === 0 ? 10 : 6;
      for (const [y, s] of [[0, 1], [WIDE, -1]]) { ctx.moveTo(x, y); ctx.lineTo(x, y + s * l); }
      if (i % 10 === 0 && (mm > 1.6 || i % 50 === 0)) { ctx.fillText(i / 10, x + (i ? 0 : 3), 25); ctx.fillText(i / 10, x + (i ? 0 : 3), WIDE - 18); }
    }
    ctx.stroke();
  }

  /** Kante in der Nähe des Punkts (Bildschirm-px) → Projektionsfunktion auf diese Kante, sonst null */
  edgeNear(cx, cy) {
    if (!this.on) return null;
    const r = this.app.workspace.getBoundingClientRect();
    const t = (this.angle * Math.PI) / 180, ux = Math.cos(t), uy = Math.sin(t);
    const local = (x, y) => { const dx = x - r.left - this.x, dy = y - r.top - this.y; return [dx * ux + dy * uy, -dx * uy + dy * ux]; };
    const [a, b] = local(cx, cy);
    if (Math.abs(a) > this.len / 2 + 10 || Math.abs(Math.abs(b) - WIDE / 2) > SNAP) return null;
    const edge = (Math.sign(b) || 1) * (WIDE / 2);
    return (x, y) => {
      const s = Math.max(-this.len / 2, Math.min(this.len / 2, local(x, y)[0]));
      return [r.left + this.x + s * ux - edge * uy, r.top + this.y + s * uy + edge * ux];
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
      if (other) { // zwei Finger: drehen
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
    this.el.addEventListener('wheel', (e) => { e.preventDefault(); e.stopPropagation(); this.turn(Math.sign(e.deltaY || e.deltaX) * (e.shiftKey ? 15 : 1)); }, { passive: false });
    for (const end of this.ends) end.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      end.setPointerCapture(e.pointerId);
      const t = (this.angle * Math.PI) / 180, ux = Math.cos(t), uy = Math.sin(t);
      const x0 = this.x, y0 = this.y, fixed = (-end.side * this.len) / 2; // das andere Ende bleibt liegen
      end.onpointermove = (ev) => {
        const r = this.app.workspace.getBoundingClientRect();
        const a = (ev.clientX - r.left - x0) * ux + (ev.clientY - r.top - y0) * uy; // Position entlang des Lineals
        const len = Math.max(MIN_LEN, Math.min(MAX_LEN, (a - fixed) * end.side));
        const mid = fixed + (end.side * len) / 2;
        this.x = x0 + mid * ux; this.y = y0 + mid * uy;
        this.len = len;
        this.update();
      };
      end.onpointerup = end.onpointercancel = () => { end.onpointermove = null; this.app.settings.rulerLen = Math.round(this.len); this.app.saveSettings(); };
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
