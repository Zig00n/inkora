// Personalisierung: Designs, Farben, Hintergrundbild, Größen, Verhalten.
import { h, idbGet, idbSet, modal, uiPrefs, isMac, isWindows, keyText, keyCombo, iconBtn, toast, isWebKitGTK } from './util.js';
import { gtkPen } from './linuxpen.js';
import { CURSOR_GROUPS, CURSOR_KINDS } from './cursor.js';
import { FONTS } from './textedit.js';
import { isTauri, openPenSettings, shellNewMachine, pickImageDataUrl as pickImageDataUrl_, setOpenMode, pickTextFile, saveTextAs, penHaptic, pickFolder } from './platform.js';
import * as UP from './update.js';
import { PAGE_SIZES } from './doc.js';
import { patternList, patternKey, patternLabel } from './draw.js';
import { managePatterns } from './patterns.js';
import LICENSE from '../LICENSE.md?raw';
// unverbindliche Übersetzungen der Nutzungsbedingungen, je App-Sprache (verbindlich bleibt LICENSE.md)
const LICENSE_TR = import.meta.glob('../docs/LICENSE.*.md', { query: '?raw', import: 'default', eager: true });
import { LANG_NAMES } from './i18n.js';
import { checkSetting, checkToolOpts } from './sicher.js';

/** Sprachen hinzufügen/entfernen (alle stecken in der App; hier wird nur gewählt, welche zur Auswahl stehen). true = geändert */

export const THEMES = {
  hell: { name: 'Hell', accent: '#7c5cff', barBg: '#ffffff', barFg: '#1f2330', sideBg: '#f6f7fb', workBg: '#e9ebf1', panelBg: '#ffffff' },
  dunkel: { name: 'Dunkel', accent: '#9d86ff', barBg: '#1d1f27', barFg: '#e7e9f0', sideBg: '#191b22', workBg: '#2a2d37', panelBg: '#262934' },
  ozean: { name: 'Ozean', accent: '#0ea5e9', barBg: '#f0f9ff', barFg: '#0c2a3d', sideBg: '#e6f4fb', workBg: '#cfe6f2', panelBg: '#ffffff' },
  sakura: { name: 'Sakura', accent: '#e64980', barBg: '#fff5f8', barFg: '#3b1d2a', sideBg: '#fdebf1', workBg: '#f6dbe5', panelBg: '#ffffff' },
  wald: { name: 'Wald', accent: '#2f9e44', barBg: '#f4faf3', barFg: '#1b2e1f', sideBg: '#e8f3e6', workBg: '#d5e6d2', panelBg: '#ffffff' },
  mitternacht: { name: 'Mitternacht', accent: '#4dabf7', barBg: '#0f172a', barFg: '#e2e8f0', sideBg: '#0b1222', workBg: '#1e293b', panelBg: '#172036' },
  sonne: { name: 'Sonnenuntergang', accent: '#f76707', barBg: '#fff8f0', barFg: '#3a2414', sideBg: '#fff0e0', workBg: '#f3dcc6', panelBg: '#ffffff' },
  kontrast: { name: 'Hoher Kontrast', accent: '#ffd400', barBg: '#000000', barFg: '#ffffff', sideBg: '#000000', workBg: '#202020', panelBg: '#111111' },
};

export const DEFAULTS = {
  theme: 'hell',
  ...THEMES.hell,
  barOpacity: 0.92,
  glassBlur: 0,
  bgImage: false,
  bgOpacity: 0.6,
  bgBlur: 0,
  bgFit: 'cover',
  iconSize: 20,
  uiFont: 13,
  radius: 8,
  pageGap: 18,
  pageShadow: true,
  showLabels: false,
  uiFontFamily: 'Segoe UI Variable',
  penOnly: false,
  pressure: true,
  eraserSmooth: true, // punktgenauer Radierer mit glatten Kanten (Maske)
  penHaptics: true, // Stiftvibration beim Schreiben und Antippen (Stifte mit Vibration, Windows)
  spellcheck: true,
  spellLang: 'de',
  textFont: 'Calibri',
  textSize: 14,
  textWidth: 320,
  lockRatio: false, // Seitenverhältnis sperren: Standard für Elemente ohne eigene Wahl im Auswahlmenü
  textAutoGrow: true, // Textfeld wächst bis zum Seitenrand
  exportScale: 3,
  exportNamePages: true, // Seitenzahlen im Dateinamen beim Seiten-Export
  exportNameFlat: true, // „(flach)“ im Dateinamen beim flachen Export
  defaultPattern: 'lined', // Schlüssel eines vorgefertigten oder Objekt eines eigenen Hintergrunds
  patterns: null, // Hintergrund-Auswahl (null = vorgefertigte); eigene als Objekt
  widths: null, // {werkzeug: [Breiten]} eigene Größen; null = vorgefertigte
  // sonst nur nebenbei gemerkt, aber mit exportiert
  lastHF: null, lastWM: null, resumePage: true, ribbonTabOrder: null, ribbonTab: 'start', rulerKind: 'ruler', rulerRadius: 40, rulerTri: 160,
  grammar: false, sideWidth: 0, sideCollapsed: false, sideRail: false, sideFoldMode: 'rail', openDir: 'doc', openDirPath: '', exportDir: 'doc', exportDirPath: '',
  newPageSize: 'match', // match | A4P | A4L | … | custom
  newPageW: 210, // mm
  newPageH: 297,
  newDocW: 210, // mm, „Eigene Maße“ im Fenster „Neues Notizbuch“
  newDocH: 297,
  endlessExport: 'A4P', // endlose Seite flach exportieren: wie OneNote auf Papier (A4P, A4L …), one = eine große Seite
  endlessTiles: false, // zu breite endlose Seiten dabei auf Blätter nebeneinander verteilen statt zu verkleinern
  gesturePinch: true,
  gestureStrike: true,
  strikeTurns: 6, // Kehrtwenden, ab denen Zickzack löscht
  shapeHoldMs: 650,
  shapeHoldTol: 4, // px
  hotkeys: {}, // {befehl: 'Strg+K'}; '' = kein Kürzel
  cursors: {}, // {gruppe: art}, siehe cursor.js
  customFonts: [],
  pageNav: 'bottom', // bottom | bottom-left | bottom-right | top | off
  presentTools: ['prev', 'page', 'next', 'laser', 'pen', 'highlighter', 'eraser', 'colors'],
  presentBarPos: 'bottom', // bottom | top | left | right
  lang: 'auto', // Sprache der Oberfläche: auto | Sprachcode (i18n.js)
  presentTool: 'laser', // Werkzeug beim Start der Präsentation; keep = aktuelles behalten
  laserMode: 'press', // press = nur bei gedrückter linker Maustaste / aufgesetztem Stift; always = folgt Maus/Stift immer (alter Wert „hover“ gilt als press)
  backup: false,
  recovery: true,
  recoveryMinutes: 3,
  guideSpacing: 10, // mm
  guideColor: '#4dabf7',
  rulerLen: 640, // px, an den Enden des Lineals ziehbar
  layout: 'single', // single | two | cover
  favorites: [],
  // Werkzeugleiste & Oberfläche
  toolbarAlign: 'left', // left | center | right
  ribbonTabs: true, // Werkzeuge in Reitern (Datei, Start …) statt einer langen Leiste
  ribbonTabsAlign: 'left', // left | center | right: Reiterzeile
  docTabs: 'always', // always | auto (Dateileiste nur bei mehreren offenen Dateien)
  docTabsPos: 'top', // top | below (zwischen Werkzeugleiste und Dokument)
  autostart: false, // mit Windows starten
  autoUpdate: true, // automatisch nach Updates suchen
  usageData: false, // anonyme Nutzungsdaten (Aptabase), nur mit Zustimmung
  crashReports: false, // Absturzberichte (Sentry), nur mit Zustimmung
  telemetryAsked: false, // Abfrage beim ersten Start schon gezeigt
  exportBg: true, // Hintergrundbild beim Export mitnehmen
  updateInterval: 7, // Tage zwischen zwei Prüfungen; 0 = bei jedem Start
  lastUpdateCheck: 0,
  openMode: 'tabs', // tabs | windows: PDF aus dem Explorer öffnen
  toolbarLayout: null, // {top:[…], sub:[…]} eigene Anordnung der Symbole
  hiddenTools: [],
  tooltips: 'full', // full | short | off
  sidebarSide: 'left',
  scrollbarLeft: false,
  followSystem: false,
  guidesOnStart: false,
  // Stift (Freihand glätten, Freihand-zu-Form, automatisch umschalten)
  inkSmoothing: 30,
  inkToShape: 'hold', // hold | always | off
  mouseSelects: false,
  penEraserEnd: 'eraser', // Stift umgedreht
  penBarrel: 'context', // Seitentaste
  // Text (Standardschriftfarbe, AutoKorrektur, Listen, Mathe)
  textColor: '#000000',
  autoCorrect: true,
  acReplace: true,
  acTwoCaps: true,
  acCapSentence: true,
  acWeekdays: true,
  autoLists: true,
  autoMath: true,
  // Speichern
  autosave: false, // alt; gilt, solange autosaveMode fehlt
  autosaveMode: '', // off | instant | delay
  autosaveSeconds: 30,
  palette: ['#111111', '#d32f2f', '#1971c2', '#2f9e44', '#f08c00', '#7048e8', '#e64980', '#ffffff'],
  hlPalette: ['#fff176', '#a5f3a1', '#9ad7ff', '#ffb3d9', '#ffcc80'],
  stamps: [
    { text: '✔', color: '#2f9e44' }, { text: '✘', color: '#d32f2f' }, { text: '★', color: '#f08c00' }, { text: '?', color: '#1971c2' },
    { text: 'Wichtig', color: '#d32f2f' }, { text: 'Erledigt', color: '#2f9e44' }, { text: 'Geprüft', color: '#1971c2' }, { text: 'Entwurf', color: '#868e96' },
  ],
};

const KEY = 'inkora.settings.v1';

export function loadSettings() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || '{}');
    // Unbrauchbares (z. B. aus einer fremden Einstellungsdatei) fällt auf den Standard zurück, sonst startet Inkora womöglich nicht mehr
    for (const k of Object.keys(s)) if (Object.hasOwn(DEFAULTS, k)) { const v = checkSetting(k, s[k], DEFAULTS[k]); if (v === undefined) delete s[k]; else s[k] = v; }
    return { ...structuredClone(DEFAULTS), ...s };
  } catch {
    return structuredClone(DEFAULTS);
  }
}
export function storeSettings(s) {
  localStorage.setItem(KEY, JSON.stringify(s));
}

function rgba(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}
function isDark(hex) {
  const n = parseInt(hex.slice(1), 16);
  return 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) < 140;
}

let bgUrl = null;
let sysListener = false;
const sysDark = () => matchMedia('(prefers-color-scheme: dark)').matches;
export async function applySettings(s0) {
  // „Wie Windows“: hell/dunkel automatisch, eigene Größen & Bild bleiben erhalten
  const s = s0.followSystem ? { ...s0, ...THEMES[sysDark() ? 'dunkel' : 'hell'] } : s0;
  if (s0.followSystem && !sysListener) {
    sysListener = true;
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => s0.followSystem && applySettings(s0));
  }
  const r = document.documentElement.style;
  r.setProperty('--ribbon-justify', { center: 'center', right: 'flex-end' }[s.toolbarAlign] || 'flex-start');
  // Reiterzeile: links | Reiter | rechts. Zentriert = echte Mitte, außer die Seiten brauchen mehr Platz
  r.setProperty('--rt-cols', { center: 'minmax(max-content, 1fr) max-content minmax(max-content, 1fr)', right: '1fr max-content max-content' }[s.ribbonTabsAlign] || 'max-content max-content 1fr');
  document.body.classList.toggle('side-right', s.sidebarSide === 'right');
  document.body.classList.toggle('scroll-left', !!s.scrollbarLeft);
  uiPrefs.tips = s.tooltips || 'full';
  r.setProperty('--accent', s.accent);
  r.setProperty('--accent-fg', isDark(s.accent) ? '#ffffff' : '#111111');
  const barOp = s.glassBlur > 0 ? Math.min(s.barOpacity, 0.85) : s.barOpacity; // Glas braucht durchscheinende Leisten
  r.setProperty('--bar-bg', rgba(s.barBg, barOp));
  r.setProperty('--bar-fg', s.barFg);
  r.setProperty('--bar-border', isDark(s.barBg) ? 'rgba(255,255,255,.09)' : 'rgba(0,0,0,.08)');
  r.setProperty('--side-bg', rgba(s.sideBg, barOp));
  r.setProperty('--work-bg', s.workBg);
  r.setProperty('--panel-bg', s.panelBg);
  r.setProperty('--muted', `color-mix(in srgb, ${s.barFg} 58%, transparent)`);
  r.setProperty('--hover', rgba(s.accent, 0.16));
  r.setProperty('--icon-size', s.iconSize + 'px');
  r.setProperty('--ui-font', s.uiFont + 'px');
  r.setProperty('--radius', s.radius + 'px');
  r.setProperty('--page-gap', s.pageGap + 'px');
  r.setProperty('--page-shadow', s.pageShadow ? '0 2px 10px rgba(0,0,0,.18)' : 'none');
  r.setProperty('--blur', s.glassBlur + 'px');
  document.body.classList.toggle('glass', s.glassBlur > 0);
  r.setProperty('--font-family', `"${s.uiFontFamily}", "Segoe UI", system-ui, sans-serif`);
  document.body.classList.toggle('show-labels', !!s.showLabels);
  document.documentElement.style.colorScheme = isDark(s.barBg) ? 'dark' : 'light';

  const bg = document.getElementById('bg-layer');
  if (s.bgImage) {
    const data = await idbGet('bgImage');
    if (data) {
      if (bgUrl) URL.revokeObjectURL(bgUrl);
      bgUrl = URL.createObjectURL(data);
      bg.style.backgroundImage = `url("${bgUrl}")`;
    }
    bg.style.opacity = s.bgOpacity;
    bg.style.filter = `blur(${s.bgBlur}px)`;
    bg.style.backgroundSize = s.bgFit === 'tile' ? 'auto' : s.bgFit;
    bg.style.backgroundRepeat = s.bgFit === 'tile' ? 'repeat' : 'no-repeat';
    document.body.style.background = s.workBg;
    // Arbeitsfläche transparent, damit das Bild sichtbar ist
    r.setProperty('--work-bg', 'transparent');
  } else {
    bg.style.opacity = 0;
    bg.style.backgroundImage = '';
    document.body.style.background = '';
  }
}

/** Art des automatischen Speicherns (ältere Einstellungen kennen nur an/aus) */
export const autosaveMode = (s) => s.autosaveMode || (s.autosave ? 'delay' : 'off');

/* ---------- Dialog ---------- */
export function openSettings(app, start = 'Design') {
  const s = app.settings;
  const save = () => { app.saveSettings(); applySettings(s); app.onSettingsChanged?.(); };
  const content = h('div.content-wrap');
  const nav = h('nav');
  const pane = h('div.set-pane');

  const row = (label, hint, ctrl) => h('div.set-row', {}, h('label', {}, label, hint ? h('small', {}, hint) : null), ctrl);
  const color = (key, label, hint) => row(label, hint, h('input', { type: 'color', value: s[key], oninput: (e) => { s[key] = e.target.value; s.theme = 'eigen'; save(); } }));
  const range = (key, label, min, max, step = 1, unit = '', hint) => {
    // Regler + Zahlenfeld zum Eintippen
    const sl = h('input', { type: 'range', min, max, step, value: s[key], oninput: () => { s[key] = +sl.value; num.value = s[key]; save(); } });
    const num = h('input.mini', { type: 'number', min, max, step: 'any', value: s[key], onkeydown: (e) => { if (e.key !== 'Escape') e.stopPropagation(); },
      onchange: () => { if (num.value !== '') s[key] = Math.max(min, Math.min(max, +num.value)); num.value = sl.value = s[key]; save(); } });
    return row(label, hint, h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } }, sl, num, h('span.unit', {}, unit)));
  };
  const check = (key, label, hint) => row(label, hint, h('input', { type: 'checkbox', checked: !!s[key], onchange: (e) => { s[key] = e.target.checked; save(); } }));
  const select = (key, label, opts, hint) => row(label, hint, h('select.mini', { onchange: (e) => { s[key] = isNaN(+e.target.value) ? e.target.value : +e.target.value; save(); } },
    Object.entries(opts).map(([v, t]) => h('option', { value: v, selected: String(s[key]) === v }, t))));

  // Startordner: Auswahl + bei „Fester Ordner“ Pfad mit Knopf zum Wählen
  const dirRows = (kind, label, hint) => {
    const key = kind + 'Dir', pk = kind + 'DirPath';
    const opts = { doc: 'Ordner der geöffneten Datei', system: 'Zuletzt benutzter Ordner (System)', fixed: 'Fester Ordner…' };
    const rows = [row(label, hint, h('select.mini', { onchange: (e) => { s[key] = e.target.value; save(); show('Speichern'); } }, // neu zeichnen: Ordnerzeile ein-/ausblenden
      Object.entries(opts).map(([v, t]) => h('option', { value: v, selected: (s[key] || 'doc') === v }, t))))];
    if ((s[key] || 'doc') === 'fixed') rows.push(row('Ordner', s[pk] || 'noch keiner gewählt', h('button.btn', { onclick: async () => {
      const d = await pickFolder(s[pk]);
      if (d) { s[pk] = d; save(); show('Speichern'); }
    } }, 'Wählen…')));
    return rows;
  };

  // Linux: zeigt live, was Inkora als Eingabe erkennt (zum Prüfen der Stift-Erkennung)
  const penProbe = () => {
    const out = h('span', { style: { fontVariantNumeric: 'tabular-nums' } }, 'Stift oder Maus über dieses Fenster bewegen');
    const names = { mouse: 'Maus', pen: 'Stift', touch: 'Finger' };
    const on = (e) => {
      if (!out.isConnected) return window.removeEventListener('pointermove', on);
      out.replaceChildren(h('span', {}, names[e.pointerType] || e.pointerType), ...(e.pointerType === 'pen' ? [', ', h('span', {}, 'Druck'), ' ' + e.pressure.toFixed(2), ...(e.buttons & 32 ? [', ', h('span', {}, 'Radierer-Ende')] : [])] : []), ...(gtkPen.seen ? [] : [' ', h('span', {}, '(noch kein Stift von GTK gemeldet)')]));
    };
    window.addEventListener('pointermove', on);
    return row('Erkannte Eingabe', 'Auf dem Stift aufsetzen zeigt den Druck', out);
  };

  const sections = {
    'Design': () => [
      h('div.presets', {}, Object.entries(THEMES).map(([k, t]) => h('div.preset', {
        onclick: () => { Object.assign(s, t); s.theme = k; delete s.name; save(); show('Design'); },
        style: { outline: s.theme === k ? `2px solid ${s.accent}` : '' },
      }, h('div.pv', { style: { background: t.workBg } }, h('i', { style: { background: t.barBg } }), h('b', { style: { background: t.accent } })), h('span', {}, t.name)))),
      color('accent', 'Akzentfarbe', 'aktive Werkzeuge, Markierungen'),
      color('barBg', 'Leisten-Hintergrund'),
      color('barFg', 'Leisten-Text & Icons'),
      color('sideBg', 'Seitenleiste'),
      color('workBg', 'Arbeitsfläche', 'Hintergrund hinter den Seiten'),
      color('panelBg', 'Dialoge & Karten'),
      range('barOpacity', 'Deckkraft der Leisten', 0.3, 1, 0.01, '', 'niedrig + Glas-Effekt = durchscheinend'),
      range('glassBlur', 'Glas-Effekt (Unschärfe)', 0, 30, 1, 'px', 'Das Dokument läuft beim Scrollen verschwommen hinter den Leisten durch'),
      h('div', { style: { display: 'flex', gap: '8px', padding: '12px 0' } },
        h('button.btn', { onclick: () => exportTheme(s) }, 'Design exportieren…'),
        h('button.btn', { onclick: () => importTheme(app, () => { save(); show('Design'); }) }, 'Design importieren…'),
        h('button.btn.danger', { onclick: () => { Object.assign(s, structuredClone(DEFAULTS)); idbSet('bgImage', null); save(); show('Design'); } }, 'Alles zurücksetzen')),
    ],
    'Hintergrundbild': () => {
      // Vorschau wie das echte Hintergrundbild: Unschärfe im Verhältnis zur Fenstergröße verkleinert
      const img = h('div.bg-img'), prev = h('div.bg-preview', { style: { background: s.workBg } }, img);
      const paint = () => {
        const k = (prev.clientWidth || 300) / innerWidth;
        Object.assign(img.style, { opacity: s.bgOpacity, filter: `blur(${s.bgBlur * k}px)`, backgroundSize: s.bgFit === 'tile' ? `${Math.round(k * 100)}%` : s.bgFit, backgroundRepeat: s.bgFit === 'tile' ? 'repeat' : 'no-repeat' });
      };
      idbGet('bgImage').then((b) => { if (b && s.bgImage) { img.style.backgroundImage = `url("${URL.createObjectURL(b)}")`; requestAnimationFrame(paint); } });
      return [
        h('p', { style: { color: 'var(--muted)', margin: '0 0 6px' } }, 'Eigenes Bild hinter den Seiten. Tipp: Leisten-Deckkraft senken und Glas-Effekt erhöhen.'),
        prev,
        h('div', { style: { display: 'flex', gap: '8px', marginBottom: '6px' } },
          h('button.btn.primary', { onclick: async () => {
            const url = await pickImageDataUrl_();
            if (!url) return;
            const blob = await (await fetch(url)).blob();
            await idbSet('bgImage', blob);
            s.bgImage = true;
            if (s.barOpacity > 0.85) s.barOpacity = 0.78;
            if (!s.glassBlur) s.glassBlur = 12;
            save();
            show('Hintergrundbild');
          } }, 'Bild wählen…'),
          h('button.btn', { onclick: async () => { await idbSet('bgImage', null); s.bgImage = false; save(); show('Hintergrundbild'); } }, 'Entfernen')),
        h('div', { oninput: paint, onchange: paint },
          range('bgOpacity', 'Sichtbarkeit', 0.05, 1, 0.01),
          range('bgBlur', 'Unschärfe', 0, 40, 1, 'px'),
          select('bgFit', 'Anpassung', { cover: 'Füllen', contain: 'Einpassen', tile: 'Kacheln' })),
      ];
    },
    'Allgemein': () => [
      row('Sprache', 'Gilt nach einem Neustart von Inkora', h('select.mini', { onchange: (e) => { s.lang = e.target.value; save(); } },
          h('option', { value: 'auto', selected: !LANG_NAMES[s.lang] }, 'Automatisch (wie das System)'),
          ...Object.entries(LANG_NAMES).map(([l, name]) => h('option.notr', { value: l, selected: s.lang === l }, name)))),
      row(isMac ? 'Beim Anmelden starten' : 'Mit Windows starten', 'Inkora öffnet sich automatisch nach dem Anmelden', h('input', { type: 'checkbox', checked: !!s.autostart, onchange: async (e) => {
        s.autostart = e.target.checked; save();
        try { await UP.setAutostart(s.autostart); } catch (err) { e.target.checked = s.autostart = !s.autostart; save(); alert('Autostart konnte nicht geändert werden: ' + err); }
      } })),
      isMac ? null : row('Neue PDF öffnen (z. B. per Doppelklick im Explorer)', 'Gilt ab dem nächsten Programmstart', h('select.mini', { onchange: (e) => { s.openMode = e.target.value; save(); setOpenMode(s.openMode); } },
        h('option', { value: 'tabs', selected: s.openMode !== 'windows' }, 'Als neuer Tab im offenen Fenster'),
        h('option', { value: 'windows', selected: s.openMode === 'windows' }, 'In einem neuen Programmfenster'))),
      select('toolbarAlign', 'Werkzeugleiste ausrichten', { left: 'Linksbündig', center: 'Zentriert', right: 'Rechtsbündig' }, 'auch per Rechtsklick auf die Werkzeugleiste'),
      select('pageNav', 'Seitenwechsel ‹ 3 / 12 ›', { bottom: 'Unten, Mitte', 'bottom-left': 'Unten links', 'bottom-right': 'Unten rechts', top: 'Oben in der Werkzeugleiste', off: 'Ausblenden' }, 'Oben lässt er sich mit „Symbole anordnen“ beliebig verschieben. Die Pfeiltasten links/rechts blättern immer.'),
      select('tooltips', 'QuickInfo-Format', { full: 'Mit Beschreibung und Tastenkürzel', short: 'Nur Name', off: 'Keine QuickInfos' }),
      row('Auf der zuletzt offenen Seite starten', 'Beim Öffnen einer Datei dort weiterlesen, wo sie geschlossen wurde', h('input', { type: 'checkbox', checked: s.resumePage !== false, onchange: (e) => { s.resumePage = e.target.checked; save(); } })),
      check('followSystem', isMac ? 'Hell/Dunkel wie macOS' : 'Hell/Dunkel wie Windows', 'Design folgt automatisch dem Farbmodus des Systems'),
      select('sidebarSide', 'Seitenleiste', { left: 'Links', right: 'Rechts' }),
      check('scrollbarLeft', 'Bildlaufleiste links'),
      check('guidesOnStart', 'Hilfslinien beim Start einblenden'),
      check('lockRatio', 'Seitenverhältnis standardmäßig sperren', 'Ziehen an den Ecken verzerrt nicht (Umschalt kehrt es kurz um). Pro Element im Auswahlmenü über das Schloss änderbar'),
    ],
    'Werkzeugleiste': () => {
      const cat = app.catalog;
      const hid = new Set(s.hiddenTools || []);
      const toggle = (k, on) => { on ? hid.delete(k) : hid.add(k); s.hiddenTools = [...hid]; save(); };
      const item = ([k, label]) => h('label.tool-check', {}, h('input', { type: 'checkbox', checked: !hid.has(k), onchange: (e) => toggle(k, e.target.checked) }), label);
      return [
        h('p', { style: { color: 'var(--muted)', margin: '0 0 6px' } }, 'Haken entfernen blendet Werkzeuge aus. Tastenkürzel funktionieren weiterhin. Anordnen: Rechtsklick auf eine Leiste → „Symbole anordnen“, dann Symbole ziehen – auf einen anderen Reiter, in die Optionsleiste oder in die untere Leiste (immer sichtbar).'),
        check('ribbonTabs', 'Werkzeuge in Gruppen (Reitern)', 'Datei, Start, Zeichnen … – aus: alle Werkzeuge in einer Leiste'),
        s.ribbonTabs === false ? null : select('ribbonTabsAlign', 'Gruppenleiste ausrichten', { left: 'Linksbündig', center: 'Zentriert', right: 'Rechtsbündig' }),
        select('toolbarAlign', 'Werkzeuge ausrichten', { left: 'Linksbündig', center: 'Zentriert', right: 'Rechtsbündig' }),
        h('h4.set-h', {}, 'Dateileiste'),
        select('docTabs', 'Dateileiste anzeigen', { always: 'Immer', auto: 'Nur wenn mehrere Dateien offen sind' }, 'Mit einer Datei wird sie ausgeblendet und erscheint, sobald eine weitere geöffnet wird'),
        select('docTabsPos', 'Position der Dateileiste', { top: 'Ganz oben', below: 'Zwischen Werkzeugleiste und Dokument' }),
        check('showLabels', 'Beschriftung unter den Werkzeugen'),
        range('iconSize', 'Icon-Größe', 14, 40, 1, 'px'),
        h('h4.set-h', {}, 'Werkzeuge'),
        h('div.tool-grid', {}, [...cat.TOOLS, ...cat.TOOLS2].map(([k, , , label]) => item([k, label]))),
        h('h4.set-h', {}, 'Bereiche'),
        h('div.tool-grid', {}, cat.RIBBON_GROUPS.map(item)),
        h('button.btn', { style: { marginTop: '10px' }, onclick: () => { s.hiddenTools = []; save(); show('Werkzeugleiste'); } }, 'Alle wieder einblenden'),
      ];
    },
    'Oberfläche': () => [
      range('iconSize', 'Icon-Größe', 14, 40, 1, 'px'),
      range('uiFont', 'Schriftgröße', 11, 18, 1, 'px'),
      range('radius', 'Ecken-Rundung', 0, 18, 1, 'px'),
      check('showLabels', 'Beschriftung unter den Werkzeugen'),
      select('uiFontFamily', 'Schriftart der Oberfläche', { 'Segoe UI Variable': 'Segoe UI', 'Bahnschrift': 'Bahnschrift', 'Calibri': 'Calibri', 'Verdana': 'Verdana', 'Consolas': 'Consolas', 'Comic Sans MS': 'Comic Sans' }),
    ],
    'Seiten': () => [
      range('pageGap', 'Abstand zwischen Seiten', 0, 60, 1, 'px'),
      check('pageShadow', 'Schatten unter Seiten'),
      (() => { // eigene Hintergründe zählen mit; Wert ist der Hintergrund selbst
        const list = ['same', ...patternList(s)];
        if (!list.some((k) => patternKey(k) === patternKey(s.defaultPattern))) list.push(s.defaultPattern);
        return row('Standard für neue Seiten und Notizbücher', 'Auch für „Neu → Inkora-Notizbuch“ im Explorer', h('select.mini', { onchange: (e) => { s.defaultPattern = list[+e.target.value]; save(); } },
          list.map((k, i) => h('option', { value: i, selected: patternKey(k) === patternKey(s.defaultPattern) }, k === 'same' ? 'Wie vorherige Seite' : patternLabel(k)))));
      })(),
      isWindows && isTauri ? row('Explorer: Rechtsklick → Neu', 'Fehlt der Eintrag „PDF-Dokument“ unter „Neu“, hier einmal einrichten – Windows fragt dafür nach Administratorrechten. Er legt ein Notizbuch mit dem Standard-Hintergrund an.', h('div', { style: { display: 'flex', gap: '6px' } },
        ...[[true, 'Einrichten…'], [false, 'Entfernen']].map(([on, label]) => h('button.btn', { onclick: () => shellNewMachine(on).then((has) => toast(has === on ? (on ? 'Eingerichtet – erscheint im Explorer nach dem nächsten Anmelden' : 'Entfernt') : 'Abgebrochen oder nicht erlaubt', has !== on)).catch((e) => toast('Hat nicht geklappt: ' + e, true)) }, label)))) : null,
      row('Hintergründe', 'Eigene erstellen, löschen, auf Standard zurücksetzen', h('button.btn', { onclick: () => managePatterns(app).then(() => show('Seiten')) }, 'Hintergründe verwalten…')),
      row('Größe neuer leerer Seiten', 'An die Seite davor anpassen (z. B. Foliengröße) oder feste Größe', h('select.mini', { onchange: (e) => { s.newPageSize = e.target.value; save(); show('Seiten'); } },
        Object.entries(PAGE_SIZES)
          .map(([v, t]) => h('option', { value: v, selected: (s.newPageSize || 'match') === v }, t)))),
      s.newPageSize === 'custom' ? row('Eigene Maße (Breite × Höhe in mm)', null, h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px' } },
        h('input.mini', { type: 'number', min: 20, max: 2000, value: s.newPageW, style: { width: '70px' }, onchange: (e) => { s.newPageW = +e.target.value || 210; save(); }, onkeydown: (e) => e.stopPropagation() }), '×',
        h('input.mini', { type: 'number', min: 20, max: 2000, value: s.newPageH, style: { width: '70px' }, onchange: (e) => { s.newPageH = +e.target.value || 297; save(); }, onkeydown: (e) => e.stopPropagation() }), 'mm')) : null,
      select('exportScale', 'Qualität der Anmerkungen beim Speichern', { 2: 'Normal (kleine Datei)', 3: 'Hoch', 4: 'Sehr hoch' }),
    ],
    'Stift & Eingabe': () => [
      ...(isWebKitGTK ? [penProbe()] : []),
      check('eraserSmooth', 'Glatte Radierkanten', 'Punktgenauer Radierer schneidet exakt rund statt in Stücken. Aus = etwas schneller auf langsamen Geräten'),
      check('penHaptics', 'Stiftvibration', 'Für Stifte mit Vibration (z. B. Surface Slim Pen 2): leichtes Rütteln beim Schreiben und beim Antippen von Knöpfen'),
      row('Vibration testen', 'Mit dem Stift auf den Knopf tippen', h('button.btn', { type: 'button', onpointerdown: (e) => {
        if (e.pointerType !== 'pen') return toast('Bitte mit dem Stift antippen – mit Maus oder Finger gibt es keine Stiftvibration.', true);
        penHaptic(e.pointerId, 'click', true).then((r) => toast('✓ ' + r), (err) => toast('Vibration nicht möglich: ' + err, true, 6000));
      } }, 'Mit Stift antippen')),
      check('pressure', 'Druckempfindlichkeit', 'Strichbreite folgt dem Stiftdruck'),
      check('penOnly', 'Nur mit Stift zeichnen', 'Finger scrollt und zoomt – ideal gegen versehentliche Striche mit der Hand'),
      check('gesturePinch', 'Zwei-Finger-Zoom', 'Mit zwei Fingern auf dem Touchscreen zoomen'),
      check('gestureStrike', 'Durchstreich-Geste', 'Mit dem Stift im Zickzack über Anmerkungen fahren löscht sie (Bilder nie)'),
      range('strikeTurns', 'Durchstreichen ab', 3, 15, 1, ' Zacken', 'Höher = unempfindlicher, falls Schrift versehentlich gelöscht wird'),
      range('inkSmoothing', 'Freihand glätten', 0, 80, 5, ' %', '0 = aus · höher = ruhigere, rundere Striche (leicht verzögert)'),
      select('inkToShape', 'Freihand in Formen umwandeln', { hold: 'Beim Zeichnen kurz halten', always: 'Immer automatisch', off: 'Aus' }, 'Linie, Rechteck, Ellipse und Dreieck werden erkannt. Solange du danach gedrückt hältst, kannst du die Form größer oder kleiner ziehen.'),
      range('shapeHoldMs', 'Form erkennen nach', 200, 2000, 50, ' ms', 'So lange musst du den Stift still halten'),
      range('shapeHoldTol', 'Toleranz beim Stillhalten', 1, 25, 1, ' px', 'Höher = leichtes Zittern stört nicht'),
      check('mouseSelects', 'Maus wählt aus, Stift zeichnet', 'Automatisch umschalten: Mit der Maus wird ausgewählt, auch wenn der Stift aktiv ist'),
      h('h4.set-h', {}, 'Stift-Tasten'),
      select('penEraserEnd', 'Stift umgedreht (Radierende)', { eraser: 'Radierer (wie eingestellt)', 'eraser-stroke': 'Ganze Striche radieren', 'eraser-point': 'Punktgenau radieren', lasso: 'Lasso-Auswahl', select: 'Auswählen', highlighter: 'Textmarker', hand: 'Verschieben (Hand)', none: 'Nichts' }),
      select('penBarrel', 'Seitentaste gedrückt halten', { context: 'Rechtsklick / Kontextmenü (Standard)', lasso: 'Lasso-Auswahl', select: 'Auswählen', 'eraser-stroke': 'Ganze Striche radieren', 'eraser-point': 'Punktgenau radieren', highlighter: 'Textmarker', hand: 'Verschieben (Hand)', undo: 'Rückgängig', redo: 'Wiederholen' }, 'Seitentaste halten und den Stift aufsetzen'),
      // Obere Taste (Bluetooth, z. B. Surface-Stifte) belegt nur Windows selbst: Knopf öffnet die passende Windows-Seite
      isWindows && isTauri ? row('Obere Stifttaste', 'Klick, Doppelklick und Halten belegt Windows – falls dein Stift so eine Taste hat', h('button.btn', { onclick: () => openPenSettings().catch((e) => toast('Konnte die Windows-Einstellungen nicht öffnen: ' + e, true)) }, 'In Windows ändern…')) : null,
    ],
    'Cursor': () => [
      h('p', { style: { color: 'var(--muted)', margin: '0 0 6px' } }, 'Aussehen des Mauszeigers je Werkzeug. „Standard“ zeigt beim Radierer einen Kreis in seiner Größe.'),
      ...Object.entries(CURSOR_GROUPS).map(([k, g]) => row(g.label, null, h('select.mini', { onchange: (e) => { s.cursors = { ...s.cursors, [k]: e.target.value }; save(); } },
        Object.entries(CURSOR_KINDS).map(([v, t]) => h('option', { value: v, selected: (s.cursors?.[k] || 'auto') === v }, v === 'auto' && k === 'eraser' ? 'Standard (Kreis)' : t))))),
    ],
    'Präsentation': () => {
      const names = { prev: 'Vorherige Seite', next: 'Nächste Seite', page: 'Seitenzahl', undo: 'Rückgängig', redo: 'Wiederholen', ruler: 'Lineal', colors: 'Farben', ...Object.fromEntries([...app.catalog.TOOLS, ...app.catalog.TOOLS2].map(([k, , t]) => [k, t.split(/ [(–]/)[0]])) };
      const L = s.presentTools;
      const done = () => { save(); show('Präsentation'); };
      const swap = (i, j) => { [L[i], L[j]] = [L[j], L[i]]; done(); };
      return [
        h('p', { style: { color: 'var(--muted)', margin: '0 0 6px' } }, 'Werkzeuge in der Leiste der Präsentation (F5), von links nach rechts.'),
        ...L.map((k, i) => row(names[k] || k, null, h('div', { style: { display: 'flex' } },
          Object.assign(iconBtn('ArrowUp', 'Nach vorn', () => swap(i, i - 1), { small: true }), { disabled: !i }),
          Object.assign(iconBtn('ArrowDown', 'Nach hinten', () => swap(i, i + 1), { small: true }), { disabled: i === L.length - 1 }),
          iconBtn('X', 'Entfernen', () => { L.splice(i, 1); done(); }, { small: true })))),
        row('Hinzufügen', null, h('select.mini', { onchange: (e) => { if (e.target.value) { L.push(e.target.value); done(); } } },
          h('option', { value: '' }, 'Werkzeug wählen …'), Object.entries(names).filter(([k]) => !L.includes(k)).map(([v, t]) => h('option', { value: v }, t)))),
        select('presentBarPos', 'Position der Leiste', { bottom: 'Unten', top: 'Oben', left: 'Links', right: 'Rechts' }),
        select('presentTool', 'Werkzeug beim Start', { laser: 'Laserpointer', pen: 'Stift', highlighter: 'Textmarker', select: 'Auswahl', hand: 'Hand', keep: 'Aktuelles Werkzeug behalten' }),
        select('laserMode', 'Laserpointer sichtbar', { press: 'Nur beim Drücken / Aufsetzen des Stifts', always: 'Immer (folgt Maus und Stift)' }),
        h('button.btn', { style: { marginTop: '10px' }, onclick: () => { s.presentTools = [...DEFAULTS.presentTools]; done(); } }, 'Zurücksetzen'),
      ];
    },
    'Updates': () => {
      const status = h('div.set-row', {}, h('label', {}, 'Status', h('small', {}, 'Noch nicht geprüft')));
      const setStatus = (t, hint) => { status.firstChild.replaceChildren(t, h('small', {}, hint || '')); };
      let upd = null, loaded = false;
      const dl = h('button.btn', { disabled: true, onclick: async () => {
        try {
          dl.disabled = true;
          await UP.downloadUpdate(upd, (p) => setStatus('Lade Update herunter … ' + Math.round(p * 100) + ' %'));
          loaded = true;
          setStatus('Update ' + upd.version + ' heruntergeladen', 'Beim Installieren startet Inkora neu. Ungespeicherte Dokumente gehen dabei nicht verloren.');
          inst.disabled = false;
        } catch (err) { setStatus('Download fehlgeschlagen', String(err)); dl.disabled = false; }
      } }, 'Update herunterladen');
      const inst = h('button.btn.primary', { disabled: true, onclick: async () => {
        if (!loaded) return;
        if (!(await UP.prepareInstall(app))) return;
        try { setStatus('Installiere …'); await UP.installUpdate(upd); } catch (err) { setStatus('Installation fehlgeschlagen', String(err)); }
      } }, 'Installieren & neu starten');
      const chk = h('button.btn', { onclick: async () => {
        setStatus('Suche nach Updates auf GitHub …');
        try {
          upd = await UP.checkUpdate();
          if (upd) { setStatus('Neue Version ' + upd.version + ' verfügbar (installiert: ' + upd.currentVersion + ')', UP.updateNotes(upd)); dl.disabled = false; }
          else setStatus('Inkora ist aktuell');
        } catch (err) { setStatus('Prüfen fehlgeschlagen', String(err.message || err)); }
      } }, 'Nach Updates prüfen');
      const ver = h('small', {}, '…');
      UP.currentVersion().then((v) => { ver.textContent = 'Installierte Version: ' + v; });
      return [
        h('p', { style: { margin: '0 0 6px' } }, ver),
        h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap', padding: '6px 0' } }, chk, dl, inst),
        status,
        check('autoUpdate', 'Automatische Updates', 'Auf GitHub nach Updates suchen, herunterladen und zum Installieren nachfragen'),
        select('updateInterval', 'Nach Updates suchen', { 0: 'Bei jedem Start', 1: 'Täglich', 7: 'Alle 7 Tage', 14: 'Alle 14 Tage', 30: 'Alle 30 Tage' },
          s.lastUpdateCheck ? 'Zuletzt geprüft: ' + new Date(s.lastUpdateCheck).toLocaleString(document.documentElement.lang || 'de') : 'Noch nie automatisch geprüft'),
        h('p', { style: { color: 'var(--muted)', fontSize: '12px', margin: '8px 0 0' } }, 'Updates kommen aus den GitHub-Releases von Inkora und sind digital signiert – veränderte Dateien werden abgelehnt.'),
      ];
    },
    'Datenschutz': () => [
      h('p', { style: { margin: '0 0 10px' } }, 'Beides ist freiwillig und hilft, Fehler zu finden und zu beheben. Nie gesendet werden deine Dokumente, Datei- oder Ordnernamen, Texte und deine IP-Adresse.'),
      check('usageData', 'Anonyme Nutzungsdaten senden', 'Inkora gestartet, Version, Betriebssystem, Sprache, welche Werkzeuge benutzt wurden. Empfänger: Aptabase (EU)'),
      check('crashReports', 'Absturzberichte senden', 'Fehlermeldung und Stelle im Programm, auch bei Abstürzen des Programmkerns. Empfänger: Sentry (EU)'),
      h('p', { style: { color: 'var(--muted)', fontSize: '12px', margin: '8px 0 0' } }, 'Ausschalten wirkt sofort. Einzelheiten stehen in den Nutzungsbedingungen unter „Datenschutz“.'),
    ],
    'Import / Export': () => [
      h('p', { style: { margin: '0 0 10px' } }, 'Alle persönlichen Einstellungen in einer Datei sichern – z. B. für einen neuen PC oder als Backup: Design, Farben, Werkzeugleiste (Anordnung & ausgeblendete Symbole), Favoriten, Stempel, eigene Seitenhintergründe und Stiftgrößen, Stift- und Text-Einstellungen, AutoKorrektur, Tastenkürzel, Lineal, Seitenleiste, Werkzeug-Optionen und auf Wunsch das Hintergrundbild.'),
      check('exportBg', 'Hintergrundbild mit exportieren', 'Macht die Datei größer'),
      h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap', padding: '10px 0' } },
        h('button.btn.primary', { onclick: () => exportAll(app) }, 'Einstellungen exportieren…'),
        h('button.btn', { onclick: () => importAll(app, () => show('Import / Export')) }, 'Einstellungen importieren…')),
      h('h4.set-h', {}, 'Nur das Design'),
      h('div', { style: { display: 'flex', gap: '8px', padding: '6px 0' } },
        h('button.btn', { onclick: () => exportTheme(s) }, 'Design exportieren…'),
        h('button.btn', { onclick: () => importTheme(app, () => { save(); show('Import / Export'); }) }, 'Design importieren…')),
    ],
    'Speichern': () => [
      h('h4.set-h', {}, '1. Automatisch in die Datei speichern'),
      h('p.set-note', {}, 'Schreibt deine Änderungen direkt in die PDF-Datei – wie Strg+S, nur ohne Drücken. Gilt nur für Dateien, die schon einen Speicherort haben (neue Notizbücher zuerst einmal speichern).'),
      row('Speichern', null, h('select.mini', { onchange: (e) => { s.autosaveMode = e.target.value; s.autosave = e.target.value !== 'off'; save(); show('Speichern'); } },
        [['off', 'Aus – nur mit Strg+S'], ['instant', 'Sofort nach jeder Änderung'], ['delay', 'Einige Sekunden nach der letzten Änderung']].map(([v, t]) => h('option', { value: v, selected: autosaveMode(s) === v }, t)))),
      ...(autosaveMode(s) === 'delay' ? [range('autosaveSeconds', 'Speichern nach', 1, 300, 1, ' s', 'Wartezeit nach der letzten Änderung – jede neue Änderung startet sie neu')] : []),
      h('h4.set-h', {}, '2. Sicherungskopie'),
      check('backup', 'Alte Fassung als .bak behalten', 'Vor jedem Überschreiben wird die bisherige Datei als „Name.pdf.bak“ daneben abgelegt – falls du zurück willst'),
      h('h4.set-h', {}, '3. Absturzschutz'),
      check('recovery', 'Ungespeichertes zwischensichern', 'Unabhängig von der Datei: Inkora legt ungespeicherte Änderungen regelmäßig intern ab und bietet sie nach einem Absturz zum Wiederherstellen an. Die PDF selbst bleibt dabei unverändert.'),
      range('recoveryMinutes', 'Zwischensichern alle', 1, 15, 1, ' min'),
      h('h4.set-h', {}, '4. Startordner'),
      h('p.set-note', {}, 'Ordner, in dem die Datei-Dialoge starten:'),
      ...dirRows('open', 'Öffnen', 'PDF öffnen, PDF einfügen'),
      ...dirRows('export', 'Speichern unter / Export', 'Speichern unter, flache PDF, Seiten extrahieren, Anhänge'),
      h('h4.set-h', {}, '5. Dateiname beim Export'),
      check('exportNamePages', 'Seitenzahlen anhängen', 'Beim Export einzelner Seiten und beim Extrahieren, z. B. „Skript (Seite 2, 4).pdf“'),
      check('exportNameFlat', '„(flach)“ anhängen', 'Bei flachen Exporten, z. B. „Skript (flach).pdf“'),
    ],
    'Hilfslinien': () => [
      h('p', { style: { color: 'var(--muted)', margin: '0 0 6px' } }, 'Raster über den Seiten zum genauen Ausrichten (nur Anzeige, wird nicht gespeichert). Ein-/ausschalten: Strg+H'),
      row('Hilfslinien einblenden', 'gilt sofort, für alle offenen Dokumente', h('input', { type: 'checkbox', checked: !!app.showGuides, onchange: (e) => app.toggleView('showGuides', e.target.checked) })),
      range('guideSpacing', 'Abstand', 1, 100, 0.5, ' mm'),
      color('guideColor', 'Farbe'),
    ],
    'Text': () => [
      check('spellcheck', 'Rechtschreibprüfung', 'Deutsch + Englisch (Wörterbücher des Systems), Vorschläge per Rechtsklick'),
      row('Grammatik & Stil prüfen (LanguageTool)', 'Prüft ganze Sätze im Textfeld, Vorschläge per Rechtsklick. Dafür wird der Text des Textfelds an LanguageTool gesendet.', h('input', { type: 'checkbox', checked: !!s.grammar, onchange: async (e) => {
        if (e.target.checked && !(await modal('Grammatikprüfung einschalten?', h('p', { style: { maxWidth: '440px' } }, 'Während du in einem Textfeld schreibst, schickt Inkora dessen Text an den Dienst LanguageTool (LanguageTooler GmbH, Deutschland) und bekommt Hinweise zu Grammatik, Zeichensetzung und Stil zurück. Andere Inhalte des Dokuments, Dateinamen und Stiftstriche werden nicht gesendet. Ausschalten wirkt sofort.'),
          [{ label: 'Abbrechen', value: false }, { label: 'Einschalten', value: true, primary: true }]))) { e.target.checked = false; return; }
        s.grammar = e.target.checked; save();
      } })),
      select('spellLang', 'Hauptsprache', { de: 'Deutsch', en: 'Englisch' }),
      select('textFont', 'Standard-Schrift', Object.fromEntries([...new Set([...FONTS, ...(s.customFonts || []), s.textFont])].sort((a, b) => a.localeCompare(b)).map((f) => [f, f]))),
      range('textSize', 'Standard-Schriftgröße', 6, 120, 1, 'px'),
      check('textAutoGrow', 'Textfelder automatisch erweitern', 'Das Feld wächst beim Schreiben mit und bricht erst am Seitenrand um'),
      range('textWidth', 'Breite neuer Textfelder (ohne Auto-Erweitern)', 120, 600, 10, 'pt'),
      row('Standard-Schriftfarbe', null, h('input', { type: 'color', value: s.textColor || '#000000', oninput: (e) => { s.textColor = e.target.value; save(); } })),
    ],
    'AutoKorrektur': () => [
      check('autoCorrect', 'AutoKorrektur während der Eingabe'),
      check('acCapSentence', 'Jeden Satz mit einem Großbuchstaben beginnen'),
      check('acTwoCaps', 'ZWei GRoßbuchstaben am Wortanfang korrigieren'),
      check('acWeekdays', 'Englische Wochentage großschreiben (monday → Monday)'),
      check('acReplace', 'Während der Eingabe ersetzen', '(c) → ©, -> → →, => → ⇒, -- → –, ... → …, :) → 🙂, +- → ±, != → ≠, 1/2 → ½'),
      h('h4.set-h', {}, 'Schreibhilfen'),
      check('autoLists', 'Listen automatisch erstellen', '„-“ oder „*“ + Leertaste → Aufzählung, „1.“ + Leertaste → Nummerierung'),
      check('autoMath', 'Mathematische Ausdrücke automatisch berechnen', '„12*3=“ + Leertaste → „12*3=36“ · auch ^, %, Klammern, sqrt(), sin()'),
    ],
    'Tastenkürzel': () => [
      h('p', { style: { color: 'var(--muted)', margin: '0 0 6px' } }, 'Auf ein Kürzel klicken und die neue Taste(n) drücken. Entf = kein Kürzel, Esc = abbrechen.'),
      h('div', { style: { padding: '4px 0 8px' } }, h('button.btn', { onclick: () => { s.hotkeys = {}; save(); show('Tastenkürzel'); } }, 'Alle zurücksetzen')),
      ...app.hotkeyActions().map((a) => hotkeyRow(app, a, row, () => { save(); show('Tastenkürzel'); })),
      h('h4.set-h', {}, 'Feste Tasten'), shortcutTable(),
    ],
    'Feedback / Vorschläge': () => {
      const text = h('textarea.feedback-text', { rows: 8, placeholder: 'Was fehlt dir, was stört, was gefällt dir? Je genauer, desto besser.', onkeydown: (e) => e.stopPropagation() });
      const mail = h('input.mini', { type: 'email', placeholder: 'name@beispiel.de', style: { width: '240px' }, onkeydown: (e) => e.stopPropagation() });
      const send = h('button.btn.primary', { onclick: async () => {
        const msg = text.value.trim();
        if (msg.length < 3) return toast('Bitte zuerst etwas hineinschreiben.', true);
        if (mail.value && !mail.checkValidity()) return toast('Die E-Mail-Adresse sieht nicht richtig aus.', true);
        send.disabled = true; send.textContent = 'Wird gesendet…';
        try {
          await (await import('./telemetry.js')).sendFeedback(msg, mail.value.trim());
          text.value = ''; toast('Danke! Dein Feedback ist angekommen.');
        } catch (e) { toast('Senden hat nicht geklappt: ' + (e.message || e) + ' – bitte später nochmal versuchen.', true, 6000); }
        send.disabled = false; send.textContent = 'Absenden';
      } }, 'Absenden');
      return [
        h('p', { style: { margin: '0 0 10px' } }, 'Vorschläge, Wünsche, Lob oder Kritik – schreib einfach drauflos. Gesendet wird nur, wenn du auf „Absenden“ klickst.'),
        text,
        row('E-Mail (freiwillig)', 'Nur falls du eine Antwort möchtest', mail),
        h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', padding: '8px 0' } }, send),
        h('p.set-note', {}, 'Mitgeschickt werden nur dein Text, deine E-Mail (falls angegeben), die Inkora-Version und das Betriebssystem – keine Dokumente, keine IP-Adresse. Empfänger: Sentry (EU).'),
      ];
    },
    'Lizenz': () => [
      h('h4.set-h', { style: { marginTop: 0 } }, 'Nutzungsbedingungen'),
      ...(LICENSE_TR[`../docs/LICENSE.${document.documentElement.lang}.md`] || LICENSE).split(/\n\s*\n/).map((t) => h('p.notr', { style: { margin: '0 0 10px', whiteSpace: 'pre-line', userSelect: 'text' } },
        t.replace(/^#+ /, '').replace(/^> /, '').replace(/\*\*/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1'))),
      h('h4.set-h', {}, 'Lizenzen anderer Software'),
      thirdPartyList(),
    ],
  };

  function show(name) {
    const top = nav.querySelector('.active')?.dataset.name === name ? pane.scrollTop : 0; // gleiche Seite neu aufgebaut: Stelle behalten
    nav.querySelectorAll('.list-item').forEach((n) => n.classList.toggle('active', n.dataset.name === name)); // nicht der Text: der ist übersetzt
    pane.innerHTML = '';
    pane.append(...sections[name]().filter(Boolean));
    pane.scrollTop = top;
  }
  for (const name of Object.keys(sections)) nav.append(h('div.list-item', { 'data-name': name, onclick: () => show(name) }, name));
  content.append(h('div.settings', {}, nav, pane));
  show(sections[start] ? start : 'Design');
  return modal('Design & Einstellungen', content, [{ label: 'Fertig', value: true, primary: true }]);
}

/** Zeile zum Umbelegen eines Kürzels */
function hotkeyRow(app, a, row, done) {
  const s = app.settings;
  const [id, label, def] = a;
  const text = () => keyLabel(app.keysOf(a).join(' / ')) || '–';
  const set = (combo) => { s.hotkeys = { ...s.hotkeys, [id]: combo }; };
  const btn = h('button.btn.hotkey', { onclick: () => {
    btn.textContent = 'Taste drücken …';
    btn.classList.add('primary');
    const stop = () => { removeEventListener('keydown', onKey, true); removeEventListener('pointerdown', stop, true); btn.textContent = text(); btn.classList.remove('primary'); };
    const onKey = (e) => {
      e.preventDefault(); e.stopPropagation();
      const combo = keyCombo(e);
      if (!combo) return; // nur Umschalt/Strg gedrückt
      stop();
      if (combo === 'Escape') return;
      if (combo === 'Delete' || combo === 'Backspace') { set(''); return done(); }
      if (FIXED_KEYS.has(combo)) return toast('„' + keyLabel(combo) + '“ ist fest vergeben.', true);
      const other = app.hotkeyActions().find((b) => b[0] !== id && app.keysOf(b).includes(combo));
      if (other) {
        const rest = app.keysOf(other).filter((k) => k !== combo);
        s.hotkeys = { ...s.hotkeys, [other[0]]: rest[0] || '' };
        toast('„' + keyLabel(combo) + '“ war bisher „' + other[1] + '“ und wurde dort entfernt.', false, 4000);
      }
      set(combo);
      done();
    };
    addEventListener('keydown', onKey, true);
    setTimeout(() => addEventListener('pointerdown', stop, true));
  } }, text());
  const own = s.hotkeys?.[id] !== undefined;
  return row(label, own ? 'Standard: ' + (keyLabel(def.join(' / ')) || 'keins') : null, h('div', { style: { display: 'flex', gap: '4px' } }, btn,
    own ? iconBtn('RotateCcw', 'Standard', () => { const k = { ...s.hotkeys }; delete k[id]; s.hotkeys = k; done(); }, { small: true }) : null));
}
/** Fremdpakete mit ihren Lizenztexten (erzeugt von scripts/third-party.mjs beim Build) */
function thirdPartyList() {
  const list = h('div', {}, 'Wird geladen …');
  fetch('/third-party-licenses.json').then((r) => r.json()).then(({ packages, texts }) => {
    list.replaceChildren(
      h('p', { style: { color: 'var(--muted)', margin: '0 0 6px' } }, `Inkora enthält ${packages.length} Bestandteile anderer Urheber. Sie stehen unter den folgenden Lizenzen:`),
      ...packages.map((p) => h('details', {},
        h('summary', { style: { cursor: 'pointer', padding: '2px 0' } }, `${p.name} ${p.version}`, p.license ? h('span', { style: { color: 'var(--muted)' } }, ' – ' + p.license) : null),
        ...p.files.map((i) => h('pre', { style: { whiteSpace: 'pre-wrap', fontSize: '11px', userSelect: 'text', margin: '4px 0 10px' } }, texts[i])))));
  }).catch(() => list.replaceChildren('Liste nicht verfügbar (third-party-licenses.json fehlt).'));
  return list;
}

const FIXED_KEYS = new Set(['Enter', 'Tab', 'Strg+Tab', 'Strg+C', 'Strg+X', 'Strg+V', 'Leertaste']);
const keyLabel = (t) => keyText(t.replace(/ArrowLeft/g, '←').replace(/ArrowRight/g, '→').replace(/ArrowUp/g, '↑').replace(/ArrowDown/g, '↓').replace(/PageUp/g, 'Bild↑').replace(/PageDown/g, 'Bild↓').replace(/Delete/g, 'Entf'));

function shortcutTable() {
  const rows = [
    ['Esc', 'Auswählen / abbrechen'], ['Leertaste halten', 'Verschieben (Hand)'], ['Doppelklick / Enter', 'Polygon beenden'],
    ['Strg+C / X / V', 'Kopieren / Ausschneiden / Einfügen'], ['Entf', 'Auswahl löschen'], ['Pfeiltasten', 'Auswahl bewegen (Umschalt = schneller)'],
    ['Strg + Mausrad', 'Zoomen'], ['Strg+Tab', 'Tab wechseln'],
    ['— im Textfeld —', ''], ['Tab / Umschalt+Tab', 'Tabulator · nächste Tabellenzelle · Listen-Einzug'], ['Strg+1', 'To-do-Kästchen'],
    ['Strg+Alt+T', 'Tabelle einfügen'], ['Alt+Umschalt+D / T', 'Datum / Uhrzeit'], ['Strg+Umschalt+> / <', 'Schrift größer / kleiner'],
    ['Einfach lostippen', 'Nach Klick auf eine leere Stelle entsteht ein Textfeld'],
  ];
  return h('table.kbd-table', {}, h('tbody', {}, rows.map(([k, v]) => h('tr', {}, h('td', {}, keyText(k)), h('td', {}, v)))));
}

const THEME_KEYS = ['accent', 'barBg', 'barFg', 'sideBg', 'workBg', 'panelBg', 'barOpacity', 'glassBlur', 'bgOpacity', 'bgBlur', 'bgFit', 'iconSize', 'uiFont', 'radius', 'pageGap', 'pageShadow', 'showLabels', 'uiFontFamily'];
function exportTheme(s) {
  const data = Object.fromEntries(THEME_KEYS.map((k) => [k, s[k]]));
  saveTextAs('inkora-design.json', JSON.stringify(data, null, 2), 'json', 'Inkora-Design');
}
async function importTheme(app, done) {
  const text = await pickTextFile();
  if (text == null) return;
  try {
    const d = JSON.parse(text);
    const ok = THEME_KEYS.map((k) => [k, checkSetting(k, d?.[k], DEFAULTS[k])]).filter(([, v]) => v !== undefined);
    if (!ok.length) throw new Error('keine Design-Datei');
    Object.assign(app.settings, Object.fromEntries(ok));
    app.settings.theme = 'eigen';
    done();
  } catch { app.toast('Ungültige Design-Datei', true); }
}

/* ---------- Alle Einstellungen exportieren / importieren ---------- */
const NOT_EXPORTED = new Set(['lastUpdateCheck', 'telemetryAsked']); // gerätebezogen
/** Kommen beim Import nur auf ausdrücklichen Wunsch mit: wohin gespeichert und was verschickt wird. [Schlüssel, Beschriftung, dazugehörige Schlüssel] */
const ASK = [['openDirPath', 'Ordner zum Öffnen', ['openDir']], ['exportDirPath', 'Ordner zum Speichern', ['exportDir']], ['grammar', 'Grammatik & Stil prüfen (LanguageTool)', []], ['usageData', 'Anonyme Nutzungsdaten senden', []], ['crashReports', 'Absturzberichte senden', []]];
const blobToDataUrl = (b) => new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(b); });

export async function exportAll(app) {
  const s = app.settings;
  const settings = Object.fromEntries(Object.entries(s).filter(([k]) => !NOT_EXPORTED.has(k)));
  let bg = null;
  if (s.exportBg && s.bgImage) { const b = await idbGet('bgImage'); if (b) bg = await blobToDataUrl(b); }
  const data = { format: 'inkora-settings', version: 1, exported: new Date().toISOString(), settings, toolOpts: app.toolOpts, bgImage: bg };
  const date = new Date().toISOString().slice(0, 10);
  if (await saveTextAs(`inkora-einstellungen-${date}.json`, JSON.stringify(data, null, 2))) app.toast('Einstellungen exportiert');
}

/** Prüft eine Export-Datei und liefert die übernehmbaren Teile (nur bekannte Schlüssel mit brauchbaren Werten); asks: nur nach Rückfrage */
export function parseSettingsFile(text) {
  const d = JSON.parse(text);
  if (d?.format !== 'inkora-settings' || typeof d.settings !== 'object' || !d.settings) throw new Error('Keine Inkora-Einstellungsdatei');
  const settings = {}, asks = {};
  for (const [k, v] of Object.entries(d.settings)) {
    if (!Object.hasOwn(DEFAULTS, k) || NOT_EXPORTED.has(k)) continue;
    const x = checkSetting(k, v, DEFAULTS[k]);
    if (x !== undefined) settings[k] = x;
  }
  for (const [k, , more] of ASK) if (settings[k]) for (const q of [...more, k]) if (q in settings) { asks[q] = settings[q]; delete settings[q]; }
  const bgOk = typeof d.bgImage === 'string' && d.bgImage.startsWith('data:image/');
  if (!bgOk) delete settings.bgImage; // ohne mitgeliefertes Bild das eigene behalten
  const toolOpts = d.toolOpts ? checkToolOpts(d.toolOpts) : null;
  const bg = bgOk ? d.bgImage : null;
  return { settings, asks, toolOpts, bg };
}

export async function importAll(app, done) {
  const text = await pickTextFile();
  if (text == null) return;
  let p;
  try { p = parseSettingsFile(text); } catch (e) { return app.toast('Ungültige Datei: ' + e.message, true); }
  const extra = ASK.filter(([k]) => p.asks[k]).map(([k, label, more]) => {
    const box = h('input', { type: 'checkbox' });
    return { box, keys: [...more, k], el: h('label.tool-check', {}, box, h('span', {}, label), typeof p.asks[k] === 'string' ? h('span.notr', { style: { overflowWrap: 'anywhere' } }, ': ' + p.asks[k]) : null) };
  });
  const ok = await modal('Einstellungen importieren', h('div', { style: { maxWidth: '420px' } }, `${Object.keys(p.settings).length} Einstellungen${p.bg ? ' und ein Hintergrundbild' : ''} werden übernommen. Deine aktuellen Einstellungen werden dabei ersetzt.`,
    extra.length ? h('p', { style: { margin: '12px 0 6px' } }, 'Das nur ankreuzen, wenn du der Datei vertraust:') : null, extra.map((q) => q.el)),
    [{ label: 'Abbrechen', value: false }, { label: 'Importieren', value: true, primary: true }]);
  if (!ok) return;
  const s = app.settings;
  Object.assign(s, p.settings);
  for (const q of extra) if (q.box.checked) for (const k of q.keys) if (k in p.asks) s[k] = p.asks[k];
  if (p.toolOpts) for (const [t, o] of Object.entries(p.toolOpts)) Object.assign(app.toolOpts[t] ||= {}, o);
  if (p.bg) { await idbSet('bgImage', await (await fetch(p.bg)).blob()); s.bgImage = true; }
  app.saveSettings(); app.saveToolOpts();
  await applySettings(s);
  app.buildRibbon(); app.onSettingsChanged?.();
  setOpenMode(s.openMode || 'tabs');
  UP.setAutostart(!!s.autostart).catch(() => {});
  app.toast('Einstellungen importiert');
  done?.();
}
