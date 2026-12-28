// Kleine Testhilfe ohne Zusatzpaket: braucht einen echten Browser (HTML-Parser, Canvas, PDF.js)
export const tests = [];
export const test = (name, fn) => tests.push([name, fn]);
export function gleich(ist, soll, was = '') {
  const a = JSON.stringify(ist), b = JSON.stringify(soll);
  if (a !== b) throw new Error(`${was}\n  ist:  ${a?.slice(0, 600)}\n  soll: ${b?.slice(0, 600)}`);
}
export function wahr(x, was = 'Bedingung nicht erfüllt') { if (!x) throw new Error(was); }
