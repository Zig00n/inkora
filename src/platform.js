// Abstraktion Desktop (Tauri) vs. Browser (nur zum Testen in der Entwicklung).
import { invoke } from '@tauri-apps/api/core';
import { t } from './i18n.js';

export const isTauri = !!window.__TAURI_INTERNALS__;

const baseName = (p) => p.split(/[\\/]/).pop();

function pickViaInput(accept, multiple) {
  return new Promise((resolve) => {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = accept;
    inp.multiple = multiple;
    inp.onchange = () => resolve([...inp.files]);
    inp.oncancel = () => resolve([]);
    inp.click();
  });
}

/** Lässt eine Textdatei (z. B. JSON) wählen und liefert ihren Inhalt oder null */
export async function pickTextFile(accept = '.json,application/json') {
  const [f] = await pickViaInput(accept, false);
  return f ? f.text() : null;
}

/** Speichert Text über den Speichern-Dialog (Browser: Download). false = abgebrochen */
export async function saveTextAs(defaultName, text, ext = 'json', label = 'Inkora-Einstellungen') {
  const path = await pickSavePath(defaultName, ext, label);
  if (!path) return false;
  await saveBytes(path, new TextEncoder().encode(text));
  return true;
}

/** Öffnet PDF-Dateien. Liefert [{name, path, bytes}]; lazy: ohne bytes (liest später openFile); dir: Startordner */
export async function pickPdfs(lazy = false, dir) {
  if (isTauri) {
    const sel = await invoke('pick_open', { dir: dir || null, filter: t('PDF-Dokumente') });
    return Promise.all(sel.map(async (path) => ({ name: baseName(path), path, bytes: lazy ? null : await readFile(path) })));
  }
  const files = await pickViaInput('application/pdf', true);
  return Promise.all(files.map(async (f) => ({ name: f.name, path: null, bytes: new Uint8Array(await f.arrayBuffer()) })));
}

export async function pickImageDataUrl() {
  const [f] = await pickViaInput('image/*', false);
  if (!f) return null;
  return new Promise((res) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.readAsDataURL(f);
  });
}

/** Ordner wählen (Einstellungen: fester Startordner). null = abgebrochen */
export async function pickFolder(dir) {
  return isTauri ? invoke('pick_folder', { dir: dir || null }) : null;
}

/** Der Rust-Kern liest und schreibt nur Dateien, die der Nutzer selbst gewählt hat (Dialog, Doppelklick) */
export const NOT_ALLOWED = 'nicht freigegeben';
/** Einmalig nach dem Update: „Zuletzt geöffnet“ freigeben. Vor dem Öffnen der ersten Datei aufrufen */
export async function importRecent(paths) { if (isTauri) await invoke('import_recent', { paths }).catch(() => {}); }

export async function readFile(path) {
  const buf = await invoke('read_file', { path });
  return new Uint8Array(buf);
}

/** foreign: Inhalt stammt aus einer PDF (Anhang) – das System warnt dann vor dem Öffnen wie bei einem Download */
export async function writeFile(path, bytes, foreign = false) {
  await invoke('write_file', bytes, { headers: { 'x-path': encodeURIComponent(path), ...(foreign ? { 'x-foreign': '1' } : {}) } });
}

/** Fragt Speicherort ab (dir: Startordner). Browser: null (dann wird heruntergeladen). */
export async function pickSavePath(defaultName, ext = 'pdf', label = 'PDF-Dokument', dir) {
  if (!isTauri) return 'download:' + defaultName;
  return invoke('pick_save', { dir: dir || null, name: defaultName, filter: t(label), ext });
}

export async function saveBytes(path, bytes, foreign = false) {
  if (path.startsWith('download:')) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([bytes], { type: /\.pdf$/i.test(path) ? 'application/pdf' : 'application/octet-stream' }));
    a.download = path.slice(9);
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    return;
  }
  await writeFile(path, bytes, foreign);
}

export async function startupFiles() {
  if (!isTauri) return [];
  try {
    const paths = await invoke('startup_files');
    return paths.map((path) => ({ name: baseName(path), path }));
  } catch {
    return [];
  }
}

/** Dateien, die ein zweiter Programmstart weiterreicht (Modus „als Tab öffnen“) */
export async function onOpenFiles(cb) {
  if (!isTauri) return;
  const { listen } = await import('@tauri-apps/api/event');
  await listen('open-files', async (e) => {
    for (const path of e.payload || []) await cb({ name: baseName(path), path });
  });
}

/** Stiftvibration. kind: 'ink' (Schreiben, läuft bis 'stop'), 'click', 'stop'.
 *  Klappt es einmal nicht, wird es bis zum nächsten Test nicht mehr versucht (spart Leerlauf bei jedem Strich). */
let hapticFailed = false;
export async function penHaptic(pointerId, kind, test = false) {
  if (!isTauri) throw 'Stiftvibration gibt es nur in der installierten App';
  if (hapticFailed && !test) return null;
  try {
    const r = await invoke('pen_haptic', { pointerId: pointerId >>> 0, kind });
    hapticFailed = false;
    return r;
  } catch (e) {
    hapticFailed = true;
    throw e;
  }
}

export async function setOpenMode(mode) {
  if (isTauri) await invoke('set_open_mode', { mode }).catch(() => {});
}

export async function setFullscreen(on) {
  if (isTauri) {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    await getCurrentWindow().setFullscreen(on);
  } else if (on) {
    await document.documentElement.requestFullscreen?.().catch(() => {});
  } else if (document.fullscreenElement) {
    await document.exitFullscreen().catch(() => {});
  }
}

/** Mac-Menüleiste in der App-Sprache; Reihenfolge wie MAC_MENU in lib.rs */
export function setMacMenu() {
  if (isTauri && document.documentElement.lang !== 'de') invoke('set_menu_texts', { texts: ['Inkora beenden', 'Inkora ausblenden', 'Andere ausblenden', 'Bearbeiten', 'Ausschneiden', 'Kopieren', 'Einsetzen', 'Alles auswählen', 'Fenster', 'Im Dock ablegen', 'Vollbild'].map(t) }).catch(() => {});
}

export async function setWindowTitle(title) {
  title = t(title);
  document.title = title;
  if (isTauri) {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    getCurrentWindow().setTitle(title).catch(() => {});
  }
}

/** Ruft cb() vor dem Schließen; gibt cb false zurück, bleibt das Fenster offen. */
export async function onCloseRequested(cb) {
  if (isTauri) {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    getCurrentWindow().onCloseRequested(async (e) => {
      if (!(await cb())) e.preventDefault();
    });
  } else {
    window.addEventListener('beforeunload', (e) => {
      if (window.__inkoraHasDirty?.()) e.preventDefault();
    });
  }
}

export { baseName };

/** Absturzberichte des Rust-Kerns an/aus (gilt sofort und ab dem nächsten Start) */
export async function setCrashReports(on) {
  if (isTauri) await invoke('set_crash_reports', { on }).catch(() => {});
}

/** Windows-Einstellungen „Stift und Windows Ink“ (obere Stifttaste) öffnen */
export async function openPenSettings() { await invoke('open_pen_settings'); }

/** Vorlage für „Neu → Inkora-Notizbuch“ im Explorer (Windows) bzw. Vorlagen-Ordner (Linux) setzen */
export async function setNewTemplate(bytes) { if (isTauri) await invoke('set_new_template', bytes); }

/** „Neu → PDF-Dokument“ systemweit ein-/austragen (Windows, fragt nach Administratorrechten); true = Eintrag vorhanden */
export async function shellNewMachine(on) { return invoke('shell_new_machine', { on }); }
