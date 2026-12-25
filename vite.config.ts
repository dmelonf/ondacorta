/// <reference types="vitest/config" />
import { execSync } from 'node:child_process';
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

/**
 * The app's version and commit, for the metadata of downloaded coverage data: the package
 * version and the short commit hash ("+" when the working tree has changes), when git is there.
 */
function appVersion(): void {
  process.env.VITE_APP_VERSION ??= (JSON.parse(readFileSync(new URL('package.json', import.meta.url), 'utf8')) as { version: string }).version;
  try {
    const hash = execSync('git rev-parse --short HEAD', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    const dirty = execSync('git status --porcelain --untracked-files=no', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    process.env.VITE_APP_COMMIT ??= hash + (dirty ? '+' : '');
  } catch {
    process.env.VITE_APP_COMMIT ??= 'unknown';
  }
}
appVersion();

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
