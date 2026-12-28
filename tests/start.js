import { tests } from './pruef.js';
import './sicherheit.test.js';
import './speichern.test.js';
import './grenzen.test.js';
import './app.test.js';

const nur = new URLSearchParams(location.search).get('nur');
const ergebnis = { ok: 0, fehler: [] };
for (const [name, fn] of tests.filter(([n]) => !nur || n.includes(nur))) {
  const p = document.createElement('div');
  try { await fn(); ergebnis.ok++; p.className = 'ok'; p.textContent = '✓ ' + name; }
  catch (e) { ergebnis.fehler.push(name + ': ' + e.message); p.className = 'fehler'; p.textContent = '✗ ' + name + '\n' + (e.stack || e.message); }
  document.getElementById('liste').append(p);
}
window.ergebnis = ergebnis;
