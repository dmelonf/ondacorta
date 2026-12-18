/** Read/write helpers for public/data/meta.json (data provenance and update status). */
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { DataMeta } from '../../src/data/meta';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const META_PATH = join(ROOT, 'public/data/meta.json');

export function readMeta(): DataMeta {
  if (!existsSync(META_PATH)) return { formatVersion: 1 };
  return JSON.parse(readFileSync(META_PATH, 'utf8')) as DataMeta;
}

export function writeMeta(meta: DataMeta): void {
  mkdirSync(dirname(META_PATH), { recursive: true });
  writeFileSync(META_PATH, JSON.stringify(meta, null, 2) + '\n');
}
