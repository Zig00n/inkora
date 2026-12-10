// Updates über GitHub-Releases (offizieller Tauri-Updater, signiert) & Autostart
import { isTauri } from './platform.js';
import { h, modal, toast } from './util.js';

export async function currentVersion() {
  if (!isTauri) return 'Browser-Vorschau';
  return (await import('@tauri-apps/api/app')).getVersion();
}

/** → Update-Objekt (version, body, download(), install()) oder null, wenn aktuell */
export async function checkUpdate() {
  if (!isTauri) throw new Error('Updates gibt es nur in der installierten App.');
  const { check } = await import('@tauri-apps/plugin-updater');
  return check();
}

/** Lädt herunter; onProgress(0..1). Die Signatur wird dabei geprüft. */
export async function downloadUpdate(update, onProgress) {
  let total = 0, got = 0;
  await update.download((e) => {
    if (e.event === 'Started') total = e.data.contentLength || 0;
    else if (e.event === 'Progress') { got += e.data.chunkLength; if (total) onProgress?.(got / total); }
  });
}

/** Installiert (Inkora wird dabei geschlossen) und startet neu */
export async function installUpdate(update) {
  await update.install();
  await (await import('@tauri-apps/plugin-process')).relaunch();
}

/** Start: automatisch prüfen, herunterladen und nach Rückfrage installieren */
/** Fällig? interval in Tagen; 0 = nur beim Programmstart */
export function updateDue(s, now = Date.now(), atStart = false) {
  const days = +s.updateInterval || 0;
  if (days === 0) return atStart;
  return now - (s.lastUpdateCheck || 0) >= days * 86400000;
}

export async function autoUpdate(app, atStart = false) {
  const s = app.settings;
  if (!isTauri || !s.autoUpdate || !updateDue(s, Date.now(), atStart) || app.updatePrompting) return;
  try {
    const u = await checkUpdate();
    s.lastUpdateCheck = Date.now();
    app.saveSettings();
    if (!u) return;
    await downloadUpdate(u);
    app.updatePrompting = true;
    const ok = await modal('Update verfügbar', h('div', { style: { whiteSpace: 'pre-wrap', maxWidth: '420px' } },
      `Inkora ${u.version} ist heruntergeladen (installiert: ${u.currentVersion}).${u.body ? '\n\n' + u.body : ''}\n\nJetzt installieren? Inkora startet dafür neu.`),
    [{ label: 'Später', value: false }, { label: 'Jetzt installieren', value: true, primary: true }]);
    app.updatePrompting = false;
    if (!ok) return;
    if (app.docs.some((d) => d.dirty)) return toast('Bitte zuerst alle Dokumente speichern, dann unter Einstellungen → Updates installieren.', true);
    await installUpdate(u);
  } catch { /* offline oder GitHub nicht erreichbar: still weiter */ }
}

/* ---------- Mit Windows starten ---------- */
export async function setAutostart(on) {
  if (!isTauri) return;
  const a = await import('@tauri-apps/plugin-autostart');
  if (on !== (await a.isEnabled())) await (on ? a.enable() : a.disable());
}
