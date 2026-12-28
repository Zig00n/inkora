// Veröffentlicht Windows sofort und ergänzt Mac und Linux im selben GitHub-Release, sobald GitHub sie gebaut hat (Linux ~5 Min., Mac ~25 Min.).
// Voraussetzung: gh angemeldet, signierter Windows-Build, alles committet, Schlüssel in ~/.inkora-keys/updater.key
// Aufruf:  node scripts/release.mjs notes.json   – {"en": "New in …", "de": "Neu in …", "fr": …} je App-Sprache
//          (oder nur ein Text: node scripts/release.mjs "Was ist neu")
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';

const run = (cmd, ...args) => execFileSync(cmd, args, { encoding: 'utf8' }).trim();
const show = (cmd, ...args) => execFileSync(cmd, args, { stdio: 'inherit' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const conf = JSON.parse(fs.readFileSync(new URL('../src-tauri/tauri.conf.json', import.meta.url)));
const version = conf.version, tag = 'v' + version;
const repo = conf.plugins.updater.endpoints[0].match(/github\.com\/([^/]+\/[^/]+)\//)[1];
// Update-Hinweis: Englisch als Haupttext, alle Sprachen in notes_i18n (die App zeigt ihre Sprache). GitHub: Englisch, Deutsch zum Aufklappen
const arg = process.argv[2] || `Inkora ${version}`;
const i18n = arg.endsWith('.json') ? JSON.parse(fs.readFileSync(arg, 'utf8')) : null;
const notes = i18n ? i18n.en || i18n.de : arg;
const body = i18n?.de && i18n.en ? `${i18n.en}\n\n<details><summary>Deutsch</summary>\n\n${i18n.de}\n</details>` : notes;
const nsis = path.join(os.homedir(), '.inkora-build', 'release', 'bundle', 'nsis');
const exe = path.join(nsis, `Inkora_${version}_x64-setup.exe`);
for (const f of [exe, exe + '.sig']) if (!fs.existsSync(f)) throw new Error('Fehlt: ' + f);
// ARM-Installer (npm run tauri build -- --target aarch64-pc-windows-msvc). Fehlt er, bekommen ARM-Geräte das x64-Update, damit sie nie hängen bleiben.
const armExe = path.join(os.homedir(), '.inkora-build', 'aarch64-pc-windows-msvc', 'release', 'bundle', 'nsis', `Inkora_${version}_arm64-setup.exe`);
const arm = fs.existsSync(armExe) && fs.existsSync(armExe + '.sig') ? [armExe, armExe + '.sig'] : [];
if (!arm.length) console.warn('Kein ARM-Build gefunden: ARM-Geräte bekommen die x64-Version.');
if (run('git', 'status', '--porcelain')) throw new Error('Bitte zuerst alles committen.');

const entry = (f) => ({ signature: fs.readFileSync(f + '.sig', 'utf8').trim(), url: `https://github.com/${repo}/releases/download/${tag}/${path.basename(f)}` });
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inkora-release-'));
const latest = path.join(dir, 'latest.json');
const info = { version, notes, ...(i18n && { notes_i18n: i18n }), pub_date: new Date().toISOString(), platforms: { 'windows-x86_64': entry(exe), 'windows-aarch64': entry(arm.length ? armExe : exe) } };
const writeLatest = () => fs.writeFileSync(latest, JSON.stringify(info, null, 2));

// 0. Symbole des Rust-Kerns (.pdb) an Sentry, damit Absturzberichte Funktionsnamen und Zeilen zeigen.
//    Die Source Maps der Oberfläche hat schon der Build hochgeladen (scripts/build-release.ps1 → vite.config.js).
const tokenFile = path.join(os.homedir(), '.inkora-keys', 'sentry.token');
if (fs.existsSync(tokenFile)) {
  const pdbs = [path.join(nsis, '..', '..', 'inkora.pdb'), path.join(armExe, '..', '..', '..', 'inkora.pdb')].filter((f) => fs.existsSync(f));
  execFileSync(process.execPath, ['node_modules/sentry/dist/bin.cjs', 'debug-files', 'upload', '--type', 'pdb', ...pdbs], {
    stdio: 'inherit',
    env: { ...process.env, SENTRY_AUTH_TOKEN: fs.readFileSync(tokenFile, 'utf8').trim(), SENTRY_ORG: 'inkora-0r', SENTRY_PROJECT: 'inkora', SENTRY_URL: 'https://de.sentry.io' },
  });
} else console.warn('Kein Sentry-Token (~/.inkora-keys/sentry.token): Symbole werden nicht hochgeladen.');

// 1. Tag hochladen → GitHub baut Mac und Linux. Windows gleich veröffentlichen.
if (!run('git', 'tag', '--list', tag)) run('git', 'tag', tag);
const sha = run('git', 'rev-parse', 'HEAD');
if (run('git', 'rev-parse', tag) !== sha) throw new Error(`${tag} zeigt auf einen anderen Stand`);
show('git', 'push', 'origin', 'main', tag);
let exists = true;
try { run('gh', 'release', 'view', tag, '--repo', repo, '--json', 'tagName'); } catch { exists = false; }
if (exists) { // erneuter Aufruf nach Abbruch: Windows ist schon online, nur Mac und Linux ergänzen
  show('gh', 'release', 'download', tag, '--repo', repo, '--pattern', 'latest.json', '--dir', dir, '--clobber');
  const old = JSON.parse(fs.readFileSync(latest, 'utf8'));
  Object.assign(info.platforms, old.platforms);
  info.notes = old.notes; // Update-Hinweis vom ersten Aufruf behalten
  if (old.notes_i18n) info.notes_i18n = old.notes_i18n;
  else delete info.notes_i18n;
  console.log('Release gibt es schon – ergänze Mac und Linux.');
} else {
  writeLatest();
  show('gh', 'release', 'create', tag, exe, exe + '.sig', ...arm, latest, '--repo', repo, '--verify-tag', '--title', `Inkora ${version}`, '--notes', body);
  console.log('Windows ist online.');
}

// 2. Mac- und Linux-Build von GitHub abwarten, holen und hier signieren (der Schlüssel verlässt den PC nicht)
const sign = (f) => execFileSync(process.execPath, ['node_modules/@tauri-apps/cli/tauri.js', 'signer', 'sign', '-f', path.join(os.homedir(), '.inkora-keys', 'updater.key'), '-p', '', '--app-version', version, f], { stdio: 'ignore' });
const findRun = async (workflow) => {
  for (let i = 0; i < 150; i++) { // bis 10 Min.: GitHub-Läufe stehen manchmal lange in der Warteschlange
    const id = run('gh', 'run', 'list', '--repo', repo, '--workflow', workflow, '--branch', tag, '--commit', sha, '--limit', '1', '--json', 'databaseId', '--jq', '.[0].databaseId // ""');
    if (id) return id;
    await sleep(4000);
  }
  throw new Error(workflow + ' ist nicht gestartet');
};
/** Wartet auf den Build. Hatte GitHub keinen freien Rechner („not acquired by Runner“), startet er neu; echte Build-Fehler nicht. */
const waitRun = async (id, label) => {
  for (let tries = 1; ; ) {
    try { execFileSync('gh', ['run', 'watch', id, '--repo', repo, '--exit-status', '--interval', '20'], { stdio: 'ignore' }); return; } catch {}
    const state = run('gh', 'run', 'view', id, '--repo', repo, '--json', 'status,conclusion', '--jq', '.status + " " + .conclusion');
    if (state === 'completed success') return;
    if (state.startsWith('completed')) {
      if (tries >= 6 || !run('gh', 'run', 'view', id, '--repo', repo).includes('not acquired by Runner')) throw new Error(`${label}-Build fehlgeschlagen`);
      tries++;
      console.log(`${label}: kein freier Rechner bei GitHub, Versuch ${tries} von 6`);
      show('gh', 'run', 'rerun', id, '--repo', repo, '--failed');
    } // sonst brach nur das Zuschauen ab (z. B. Netz): weiter warten
    await sleep(20000);
  }
};
/** Build abwarten, Dateien umbenennen, die erste (das Update-Paket) signieren und alles in den Release laden */
const publish = async (label, workflow, name, platforms, files) => {
  if (platforms.every((p) => info.platforms[p])) return console.log(label + ' ist schon online.');
  const id = await findRun(workflow);
  console.log(label + '-Build läuft:', `https://github.com/${repo}/actions/runs/${id}`);
  await waitRun(id, label);
  const d = path.join(dir, name);
  show('gh', 'run', 'download', id, '--repo', repo, '--name', name, '--dir', d);
  const out = files.map(([from, to]) => { const t = path.join(dir, to); fs.renameSync(path.join(d, from), t); return t; });
  sign(out[0]);
  // --clobber: Reste eines abgebrochenen Aufrufs ersetzen (in latest.json stehen sie noch nicht)
  show('gh', 'release', 'upload', tag, ...out, out[0] + '.sig', '--clobber', '--repo', repo);
  for (const p of platforms) info.platforms[p] = entry(out[0]);
  writeLatest();
  show('gh', 'release', 'upload', tag, latest, '--clobber', '--repo', repo);
  console.log(label + ' ist online.');
};

// Linux zuerst: in ~5 Min. fertig, der Mac-Build braucht ~25 Min. und hängt manchmal. Fehlt eins, kommt das andere trotzdem.
for (const args of [
  // AppImage aktualisiert sich selbst, .deb nicht
  ['Linux', 'linux.yml', 'linux', ['linux-x86_64'], [['Inkora.AppImage', `Inkora_${version}_amd64.AppImage`], ['Inkora.deb', `Inkora_${version}_amd64.deb`]]],
  ['Mac', 'macos.yml', 'macos', ['darwin-aarch64', 'darwin-x86_64'], [['Inkora.app.tar.gz', `Inkora_${version}_universal.app.tar.gz`], ['Inkora.dmg', `Inkora_${version}_universal.dmg`]]],
]) {
  try { await publish(...args); } catch (e) {
    console.error(`${args[0]} fehlt in diesem Release: ${e.message}\nZum Ergänzen das Skript noch einmal aufrufen.`);
    process.exitCode = 1;
  }
}
console.log('Dateien:', dir);
