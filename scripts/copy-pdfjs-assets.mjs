// Kopiert Schriften/CMaps von PDF.js nach public/, damit alle PDFs korrekt dargestellt werden.
import { cpSync, mkdirSync } from 'node:fs';
mkdirSync('public/pdfjs', { recursive: true });
for (const d of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
  try { cpSync(`node_modules/pdfjs-dist/${d}`, `public/pdfjs/${d}`, { recursive: true }); } catch {}
}
