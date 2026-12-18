/// <reference types="vitest/config" />
import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Publish the license texts with the site. Minification removes license headers from the code,
 * so the full notices (MIT texts, NTIA's required VOACAP acknowledgment, data attributions)
 * are shipped as plain-text files and linked from "Fuentes de datos y créditos".
 */
function legalFiles(): Plugin {
  return {
    name: 'legal-files',
    apply: 'build',
    generateBundle() {
      for (const [src, out] of [
        ['THIRD_PARTY_NOTICES.md', 'THIRD_PARTY_NOTICES.txt'],
        ['LICENSE', 'LICENSE.txt'],
      ]) {
        this.emitFile({ type: 'asset', fileName: out, source: readFileSync(new URL(src, import.meta.url), 'utf8') });
      }
    },
  };
}

// GitHub Pages project sites are served from /<repository-name>/. The workflow sets BASE_PATH
// from the repository name; the default matches the repository (dmelonf/ondacorta).
// Override with BASE_PATH=/ for local previews at the root.
const base = process.env.BASE_PATH ?? '/ondacorta/';

export default defineConfig({
  base,
  plugins: [react(), legalFiles()],
  worker: { format: 'es' },
  build: {
    target: 'es2020',
    sourcemap: false,
    assetsInlineLimit: 0,
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts', 'src/**/*.test.ts'],
    testTimeout: 30000,
  },
});
