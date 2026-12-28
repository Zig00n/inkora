// Freiwillige Absturzberichte (Sentry) und anonyme Nutzungsdaten (Aptabase). Beides nur mit Zustimmung,
// beim ersten Start abgefragt und in den Einstellungen unter „Datenschutz“ schaltbar.
import { h, modal } from './util.js';
import * as platform from './platform.js';

const DSN = 'https://003d342f5d64f25059e18c5421a3a43d@o4512594584731648.ingest.de.sentry.io/4512594611077200';
const APTABASE_KEY = 'A-EU-7499440345';
const VERSION = __APP_VERSION__;

let settings = null, sentry = null, aptabase = null;

/** Pfade (Windows, macOS, Linux) aus Texten entfernen: können Benutzer- und Dateinamen enthalten */
// Bis zur ersten Dateiendung (Namen mit Leerzeichen), sonst bis zum nächsten Leerzeichen
const END = String.raw`(?:[^"'<>|\r\n]*?\.[A-Za-z0-9]{1,5}(?=[\s"'<>|,;:)\]]|$)|[^\s"'<>|]*)`;
const WIN = new RegExp(String.raw`(?:(?<![A-Za-z])[A-Za-z]:[\\/]|\\\\(?=[^\s\\]))` + END, 'g'); // auch \\Server\Freigabe
const UNIX = new RegExp(String.raw`(?<![\w:/])/(?:Users|home|Volumes|private|mnt|media)/` + END, 'g');
export const scrub = (t) => (typeof t === 'string' ? t.replace(WIN, '<Pfad>').replace(UNIX, '<Pfad>') : t);

/** Wo geklickt wurde, nur aus Elementnamen und Klassen: Beschriftungen und Hinweise enthalten Dateinamen, Pfade und Text aus Dokumenten */
function where(el) {
  const out = [];
  for (let i = 0; el?.tagName && i < 5; i++, el = el.parentElement) out.unshift([el.tagName.toLowerCase(), ...el.classList].join('.'));
  return out.join(' > ');
}
const crumb = (b, hint) => (settings?.crashReports && b.category === 'ui.click' ? { category: b.category, timestamp: b.timestamp, message: where(hint?.event?.target) } : null);

function clean(e) {
  if (!settings?.crashReports) return null;
  // Ohne Angabe nimmt Sentry die IP der Verbindung und leitet daraus Stadt/Land ab: leere Adresse vorgeben
  e.user = { ip_address: '0.0.0.0' }; delete e.server_name;
  if (e.message) e.message = scrub(e.message);
  for (const x of e.exception?.values || []) x.value = scrub(x.value);
  e.breadcrumbs = (e.breadcrumbs || []).filter((b) => b.category === 'ui.click' || b.category === 'navigation');
  return e;
}

async function syncCrash() {
  const on = !!settings.crashReports;
  platform.setCrashReports(on);
  if (on) await loadSentry();
}

/** Sentry laden; Fehlerberichte filtert clean() trotzdem nach der Einstellung (für Feedback auch ohne Zustimmung zu Absturzberichten) */
export async function loadSentry(more = {}) {
  if (!sentry) {
    sentry = await import('@sentry/browser');
    sentry.init({
      dsn: DSN, release: 'inkora@' + VERSION, sendDefaultPii: false,
      environment: import.meta.env.DEV ? 'development' : 'production',
      beforeSend: clean, beforeBreadcrumb: crumb,
      integrations: (all) => all.filter((i) => i.name !== 'BrowserSession'), // keine Start-Meldungen: nur bei Fehlern senden
      ...more, // Tests: eigener Versand
    });
    // beforeSend läuft nicht für Feedback: hier geht nur mit, was das Fenster verspricht
    sentry.addEventProcessor((e) => { if (e.type === 'feedback') { delete e.breadcrumbs; delete e.extra; delete e.tags; } return e; });
    sentry.setUser({ ip_address: '0.0.0.0' }); // keine IP speichern, auch nicht beim Feedback
  }
  return sentry;
}

/** Feedback / Vorschlag aus den Einstellungen: geht nur beim Klick auf „Absenden“ an Sentry (User Feedback) */
export async function sendFeedback(message, email) {
  const S = await loadSentry();
  S.captureFeedback({ message: scrub(message), ...(email ? { email } : {}), source: 'settings' }, { includeReplay: false });
  if (!(await S.flush(8000))) throw new Error('Keine Verbindung zum Server');
}

async function syncUsage(atStart) {
  if (!settings.usageData) return;
  if (!aptabase) {
    aptabase = await import('@aptabase/web');
    aptabase.init(APTABASE_KEY, { appVersion: VERSION, isDebug: !!import.meta.env.DEV });
  }
  if (atStart) track('app_started');
}

/** Anonymes Ereignis, nur bei Zustimmung. props: nur feste Werte (Werkzeugname o. Ä.), nie Datei- oder Textinhalte */
export function track(name, props) {
  if (settings?.usageData && aptabase) aptabase.trackEvent(name, props).catch(() => {});
}

/** Beim Start und nach jeder Änderung in den Einstellungen */
export async function applyTelemetry(s, atStart = false) {
  settings = s;
  await Promise.all([syncCrash(), syncUsage(atStart)]);
}

/** Einmalige Abfrage beim allerersten Start (auch nach dem Update für bisherige Nutzer) */
export async function askConsent(app) {
  const s = app.settings;
  if (s.telemetryAsked) return;
  const box = (label, hint) => {
    const c = h('input', { type: 'checkbox' });
    return [c, h('label', { style: { display: 'flex', gap: '10px', alignItems: 'flex-start', margin: '10px 0', cursor: 'pointer' } },
      c, h('span', {}, h('b', {}, label), h('br'), h('small', { style: { color: 'var(--muted)' } }, hint)))];
  };
  const [usage, usageRow] = box('Anonyme Nutzungsdaten senden', 'Zum Beispiel: Inkora gestartet, Version, Betriebssystem, welches Werkzeug benutzt wurde. Empfänger: Aptabase (EU).');
  const [crash, crashRow] = box('Absturzberichte senden', 'Fehlermeldung und Stelle im Programm, wenn etwas schiefgeht. Empfänger: Sentry (EU).');
  const ok = await modal('Hilf, Inkora zu verbessern', h('div', { style: { maxWidth: '460px' } },
    h('p', { style: { margin: '0 0 6px' } }, 'Darf Inkora anonyme Daten senden? Damit lassen sich Fehler finden und beheben, die sonst niemand bemerkt.'),
    usageRow, crashRow,
    h('p', { style: { margin: '8px 0 0', fontSize: '12px', color: 'var(--muted)' } },
      'Nie gesendet werden deine Dokumente, Datei- oder Ordnernamen, Texte und deine IP-Adresse. Beides ist freiwillig und lässt sich jederzeit in den Einstellungen unter „Datenschutz“ ändern.')),
  [{ label: 'Alles ablehnen', value: false }, { label: 'Auswahl speichern', value: true, primary: true }], { sticky: true });
  s.usageData = ok === true && usage.checked;
  s.crashReports = ok === true && crash.checked;
  s.telemetryAsked = true;
  app.saveSettings();
  await applyTelemetry(s, true);
}
