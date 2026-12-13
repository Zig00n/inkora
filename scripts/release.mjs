// Veröffentlicht Windows sofort und ergänzt die Mac-App im selben GitHub-Release, sobald GitHub sie gebaut hat (ca. 15 Min.).
// Voraussetzung: gh angemeldet, signierter Windows-Build, alles committet, Schlüssel in ~/.inkora-keys/updater.key
// Aufruf:  node scripts/release.mjs "Was ist neu"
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
const notes = process.argv[2] || `Inkora ${version}`;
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
const info = { version, notes, pub_date: new Date().toISOString(), platforms: { 'windows-x86_64': entry(exe), 'windows-aarch64': entry(arm.length ? armExe : exe) } };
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

// 1. Tag hochladen → GitHub baut die Mac-App. Windows gleich veröffentlichen.
if (!run('git', 'tag', '--list', tag)) run('git', 'tag', tag);
const sha = run('git', 'rev-parse', 'HEAD');
if (run('git', 'rev-parse', tag) !== sha) throw new Error(`${tag} zeigt auf einen anderen Stand`);
show('git', 'push', 'origin', 'main', tag);
writeLatest();
show('gh', 'release', 'create', tag, exe, exe + '.sig', ...arm, latest, '--repo', repo, '--verify-tag', '--title', `Inkora ${version}`, '--notes', notes);
console.log('Windows ist online.');
let id = '';
for (let i = 0; i < 30 && !id; i++) {
  await sleep(4000);
  id = run('gh', 'run', 'list', '--repo', repo, '--workflow', 'macos.yml', '--branch', tag, '--commit', sha, '--limit', '1', '--json', 'databaseId', '--jq', '.[0].databaseId // ""');
}
if (!id) throw new Error('Mac-Build ist nicht gestartet');
console.log('Mac-Build läuft:', `https://github.com/${repo}/actions/runs/${id}`);
execFileSync('gh', ['run', 'watch', id, '--repo', repo, '--exit-status', '--interval', '20'], { stdio: 'ignore' });

// 2. Mac-App holen und hier signieren (der Schlüssel verlässt den PC nicht)
show('gh', 'run', 'download', id, '--repo', repo, '--name', 'macos', '--dir', dir);
const macTar = path.join(dir, `Inkora_${version}_universal.app.tar.gz`), dmg = path.join(dir, `Inkora_${version}_universal.dmg`);
fs.renameSync(path.join(dir, 'Inkora.app.tar.gz'), macTar);
fs.renameSync(path.join(dir, 'Inkora.dmg'), dmg);
execFileSync(process.execPath, ['node_modules/@tauri-apps/cli/tauri.js', 'signer', 'sign', '-f', path.join(os.homedir(), '.inkora-keys', 'updater.key'), '-p', '', macTar], { stdio: 'ignore' });

// 3. Mac-App ins Release, Update-Info ergänzen
info.platforms['darwin-aarch64'] = info.platforms['darwin-x86_64'] = entry(macTar);
writeLatest();
show('gh', 'release', 'upload', tag, dmg, macTar, macTar + '.sig', '--repo', repo);
show('gh', 'release', 'upload', tag, latest, '--clobber', '--repo', repo);
console.log('Mac ist online. Dateien:', dir);
