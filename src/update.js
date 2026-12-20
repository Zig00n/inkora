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

/** Update-Hinweis in der Sprache der Oberfläche (latest.json: notes_i18n), sonst der Standardtext */
export const updateNotes = (u) => u?.rawJson?.notes_i18n?.[document.documentElement.lang] || u?.body || '';

/** Lädt herunter; onProgress(0..1). Die Signatur wird dabei geprüft. */
export async function downloadUpdate(update, onProgress) {
  let total = 0, got = 0;
  await update.download((e) => {
    if (e.event === 'Started') total = e.data.contentLength || 0;
    else if (e.event === 'Progress') { got += e.data.chunkLength; if (total) onProgress?.(got / total); }
  });
}

/** Ungespeicherte Dokumente vor dem Update: speichern oder für nach dem Neustart sichern. false = abgebrochen */
export async function prepareInstall(app) {
  if (app.viewer?.editing) app.text.finish();
  const dirty = app.docs.filter((d) => d.dirty);
  if (!dirty.length) return true;
  const r = await modal('Ungespeicherte Änderungen', h('div', { style: { maxWidth: '440px' } },
    h('ul', {}, dirty.map((d) => h('li', {}, d.name))),
    h('p', {}, 'Du musst nicht speichern: Inkora merkt sich den jetzigen Stand und bietet dir nach dem Update an, ihn wiederherzustellen.')), [
    { label: 'Abbrechen', value: 'cancel' },
    { label: 'Alle speichern & installieren', value: 'save' },
    { label: 'Ohne Speichern installieren', value: 'keep', primary: true },
  ], { escValue: 'cancel' });
  if (r === 'save') {
    for (const d of dirty) if (!(await app.save(d)) || d.dirty) return false;
    return true;
  }
  if (r !== 'keep') return false;
  const { saveRecoveryNow } = await import('./features.js');
  if (await saveRecoveryNow(app)) return true;
  toast('Der Stand konnte nicht gesichert werden. Bitte speichere die Dokumente zuerst.', true, 5000);
  return false;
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
      h('div', {}, `Inkora ${u.version} ist heruntergeladen (installiert: ${u.currentVersion}).`),
      updateNotes(u) ? h('div.notr', { style: { margin: '12px 0' } }, updateNotes(u)) : null,
      h('div', { style: { marginTop: '12px' } }, 'Jetzt installieren? Inkora startet dafür neu.')),
    [{ label: 'Später', value: false }, { label: 'Jetzt installieren', value: true, primary: true }]);
    app.updatePrompting = false;
    if (!ok) return;
    if (!(await prepareInstall(app))) return;
    await installUpdate(u);
  } catch { /* offline oder GitHub nicht erreichbar: still weiter */ }
}

/* ---------- Mit Windows starten ---------- */
export async function setAutostart(on) {
  if (!isTauri) return;
  const a = await import('@tauri-apps/plugin-autostart');
  if (on !== (await a.isEnabled())) await (on ? a.enable() : a.disable());
}
