// Linux (WebKitGTK): Der Stift kommt als Maus ohne Druck an. Der Rust-Kern liest Gerät und Druck bei GTK mit
// (lib.rs → linux_pen) und meldet sie hier; vor allen anderen Zuhörern werden sie in die Zeiger-Ereignisse eingetragen.
import { isWebKitGTK } from './util.js';

/** Zuletzt von GTK gemeldet: kind 0 = Maus, 1 = Stift, 2 = Radierer-Ende; pressure 0–1 */
export const gtkPen = { kind: 0, pressure: 0.5, seen: false };

const TYPES = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'pointerover', 'pointerenter', 'pointerleave', 'pointerout', 'pointerrawupdate'];

/** Ereignis als Stift umschreiben (eigene Eigenschaften überdecken die des Browsers) */
function asPen(e) {
  const up = e.type === 'pointerup' || e.type === 'pointercancel';
  const pressure = up ? 0 : e.buttons ? Math.max(gtkPen.pressure, 0.01) : 0; // schwebend: 0 wie bei echten Stift-Ereignissen
  const props = { pointerType: { value: 'pen' }, pressure: { value: pressure } };
  if (gtkPen.kind === 2) props.buttons = { value: e.buttons ? e.buttons | 32 : 0 }; // Radierer-Ende wie unter Windows (Bit 32)
  Object.defineProperties(e, props);
  if (e.getCoalescedEvents) {
    const list = e.getCoalescedEvents.call(e);
    for (const c of list) if (c.pointerType === 'mouse') Object.defineProperties(c, { pointerType: { value: 'pen' }, pressure: { value: pressure } });
    Object.defineProperty(e, 'getCoalescedEvents', { value: () => list });
  }
}

export function initLinuxPen() {
  if (!isWebKitGTK) return;
  window.__gtkPen = (kind, pressure) => { gtkPen.kind = kind; gtkPen.pressure = pressure; if (kind) gtkPen.seen = true; };
  for (const t of TYPES) window.addEventListener(t, (e) => { if (gtkPen.kind && e.pointerType === 'mouse') asPen(e); }, true);
}
