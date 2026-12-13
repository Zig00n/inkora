import { defineConfig } from 'vite';
import fs from 'node:fs';
const { version } = JSON.parse(fs.readFileSync(new URL('./src-tauri/tauri.conf.json', import.meta.url), 'utf8'));
export default defineConfig({
  clearScreen: false,
  server: { port: 5173, strictPort: true },
  build: { target: 'esnext', chunkSizeWarningLimit: 4000 },
  define: { __APP_VERSION__: JSON.stringify(version) }, // für Absturzberichte und Nutzungsdaten
});
