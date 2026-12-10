// Veröffentlicht Windows + macOS als ein GitHub-Release. Schlägt der Mac-Build fehl, wird nichts veröffentlicht.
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
if (run('git', 'status', '--porcelain')) throw new Error('Bitte zuerst alles committen.');

// 1. Tag hochladen → GitHub baut die Mac-App
if (!run('git', 'tag', '--list', tag)) run('git', 'tag', tag);
const sha = run('git', 'rev-parse', 'HEAD');
if (run('git', 'rev-parse', tag) !== sha) throw new Error(`${tag} zeigt auf einen anderen Stand`);
show('git', 'push', 'origin', 'main', tag);
let id = '';
for (let i = 0; i < 30 && !id; i++) {
  await sleep(4000);
  id = run('gh', 'run', 'list', '--repo', repo, '--workflow', 'macos.yml', '--branch', tag, '--commit', sha, '--limit', '1', '--json', 'databaseId', '--jq', '.[0].databaseId // ""');
}
if (!id) throw new Error('Mac-Build ist nicht gestartet');
console.log('Mac-Build läuft:', `https://github.com/${repo}/actions/runs/${id}`);
execFileSync('gh', ['run', 'watch', id, '--repo', repo, '--exit-status', '--interval', '20'], { stdio: 'ignore' });

// 2. Mac-App holen und hier signieren (der Schlüssel verlässt den PC nicht)
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inkora-release-'));
show('gh', 'run', 'download', id, '--repo', repo, '--name', 'macos', '--dir', dir);
const macTar = path.join(dir, `Inkora_${version}_universal.app.tar.gz`), dmg = path.join(dir, `Inkora_${version}_universal.dmg`);
fs.renameSync(path.join(dir, 'Inkora.app.tar.gz'), macTar);
fs.renameSync(path.join(dir, 'Inkora.dmg'), dmg);
execFileSync(process.execPath, ['node_modules/@tauri-apps/cli/tauri.js', 'signer', 'sign', '-f', path.join(os.homedir(), '.inkora-keys', 'updater.key'), '-p', '', macTar], { stdio: 'ignore' });

// 3. Update-Info + Release
const entry = (f) => ({ signature: fs.readFileSync(f + '.sig', 'utf8').trim(), url: `https://github.com/${repo}/releases/download/${tag}/${path.basename(f)}` });
const mac = entry(macTar);
const latest = path.join(dir, 'latest.json');
fs.writeFileSync(latest, JSON.stringify({ version, notes, pub_date: new Date().toISOString(), platforms: { 'windows-x86_64': entry(exe), 'darwin-aarch64': mac, 'darwin-x86_64': mac } }, null, 2));
show('gh', 'release', 'create', tag, exe, exe + '.sig', dmg, macTar, macTar + '.sig', latest, '--repo', repo, '--verify-tag', '--title', `Inkora ${version}`, '--notes', notes);
console.log('Veröffentlicht. Dateien:', dir);
