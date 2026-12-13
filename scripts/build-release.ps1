# Baut die signierten Windows-Installer (x64 und ARM) für einen Release. Danach: node scripts/release.mjs "Was ist neu"
# Mit ~/.inkora-keys/sentry.token werden dabei die Source Maps der Oberfläche an Sentry hochgeladen (siehe vite.config.js).
$env:PATH = "$env:USERPROFILE\.cargo\bin;${env:ProgramFiles(x86)}\Microsoft Visual Studio\2022\BuildTools\VC\Tools\Llvm\ARM64\bin;$env:PATH"
Set-Location (Join-Path $PSScriptRoot '..')
$env:TAURI_SIGNING_PRIVATE_KEY = "$env:USERPROFILE\.inkora-keys\updater.key"
$env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = ''
$token = "$env:USERPROFILE\.inkora-keys\sentry.token"
if (Test-Path $token) { $env:SENTRY_AUTH_TOKEN = (Get-Content $token -Raw).Trim() } else { 'Kein Sentry-Token: Source Maps werden nicht hochgeladen.' }
"=== x64 ==="
npm run tauri -- build
if ($LASTEXITCODE) { exit $LASTEXITCODE }
"=== ARM ==="
npm run tauri -- build --target aarch64-pc-windows-msvc
exit $LASTEXITCODE
