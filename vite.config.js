import { defineConfig } from 'vite';
import { sentryVitePlugin } from '@sentry/vite-plugin';
import fs from 'node:fs';
const { version } = JSON.parse(fs.readFileSync(new URL('./src-tauri/tauri.conf.json', import.meta.url), 'utf8'));
// Nur Release-Builds haben das Token (scripts/release-build.ps1): dann Source Maps erzeugen, an Sentry hochladen
// und wieder löschen, damit sie nicht in der App landen. Ohne Token: keine Source Maps, kein Upload.
const token = process.env.SENTRY_AUTH_TOKEN;
export default defineConfig({
  clearScreen: false,
  server: { port: 5173, strictPort: true },
  build: { target: 'esnext', chunkSizeWarningLimit: 4000, sourcemap: token ? 'hidden' : false },
  define: { __APP_VERSION__: JSON.stringify(version) }, // für Absturzberichte und Nutzungsdaten
  plugins: token ? [sentryVitePlugin({
    org: 'inkora-0r', project: 'inkora', url: 'https://de.sentry.io', authToken: token, telemetry: false,
    release: { name: 'inkora@' + version },
    sourcemaps: { delete: true }, // nach dem Upload nicht in dist/ schreiben, also nicht in die App
  })] : [],
});
