/**
 * Build public/iono/monthMM.bin from the DVOACAP coefficient files.
 *
 * Source: https://github.com/VE3NEA/DVOACAP, files DVoaData/CoeffMM.dat and
 * DVoaData/FOF2CCIRMM.dat (MM = 01..12). These are VOACAP's coefficient files
 * (NTIA/ITS, U.S. Government work), copied unchanged by DVOACAP; DVOACAP's MIT
 * licence covers its code, not these data. Origin and terms: THIRD_PARTY_NOTICES.md
 * ("VOACAP coefficient maps"); see also docs/PROPAGATION_ENGINE.md.
 *
 * Usage:
 *   npx tsx scripts/build-iono-data.ts [path/to/DVoaData]
 *
 * Without an argument the files are read from data-raw/dvoacap/DVoaData, and
 * downloaded there first (pinned commit) if missing. data-raw/ is git-ignored.
 * The output layout is documented in src/propagation/voacap/ionodata.ts.
 */
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  COEFF_BLOCK_BYTES,
  FOF2_BLOCK_BYTES,
  encodeIonoMonth,
  ionoMonthFileName,
  parseIonoMonth,
} from '../src/propagation/voacap/ionodata';

/** DVOACAP commit the data were taken from ("fix MIT license notice", 2026-09-22). */
const DVOACAP_COMMIT = '5acb7cea9a316a46f4576ec12516918afe900de5';
const RAW_BASE = `https://raw.githubusercontent.com/VE3NEA/DVOACAP/${DVOACAP_COMMIT}/DVoaData`;

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const mm = (m: number): string => String(m).padStart(2, '0');

async function ensureSource(dir: string, download: boolean): Promise<void> {
  for (let m = 1; m <= 12; m++) {
    for (const name of [`Coeff${mm(m)}.dat`, `FOF2CCIR${mm(m)}.dat`]) {
      const file = join(dir, name);
      if (existsSync(file)) continue;
      if (!download) throw new Error(`Missing ${file}`);
      const url = `${RAW_BASE}/${name}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Download failed (${res.status}): ${url}`);
      await mkdir(dir, { recursive: true });
      await writeFile(file, new Uint8Array(await res.arrayBuffer()));
      console.log(`downloaded ${name}`);
    }
  }
}

async function main(): Promise<void> {
  const argDir = process.argv[2];
  const srcDir = argDir ? resolve(argDir) : join(root, 'data-raw', 'dvoacap', 'DVoaData');
  await ensureSource(srcDir, !argDir);

  const outDir = join(root, 'public', 'iono');
  await mkdir(outDir, { recursive: true });
  const manifest: {
    source: string;
    commit: string;
    license: string;
    format: string;
    files: { month: number; file: string; bytes: number; sha256: string }[];
  } = {
    source: 'https://github.com/VE3NEA/DVOACAP (DVoaData)',
    commit: DVOACAP_COMMIT,
    license: "VOACAP coefficient files (NTIA/ITS, U.S. Government work), unchanged from DVOACAP; not covered by DVOACAP's MIT licence. See THIRD_PARTY_NOTICES.md",
    format: 'see src/propagation/voacap/ionodata.ts',
    files: [],
  };

  for (let m = 1; m <= 12; m++) {
    const coeff = new Uint8Array(await readFile(join(srcDir, `Coeff${mm(m)}.dat`)));
    const fof2 = new Uint8Array(await readFile(join(srcDir, `FOF2CCIR${mm(m)}.dat`)));
    if (coeff.byteLength !== COEFF_BLOCK_BYTES) throw new Error(`Coeff${mm(m)}.dat: unexpected size ${coeff.byteLength}`);
    if (fof2.byteLength !== FOF2_BLOCK_BYTES) throw new Error(`FOF2CCIR${mm(m)}.dat: unexpected size ${fof2.byteLength}`);

    const bin = encodeIonoMonth(m, coeff, fof2);
    // round-trip check
    const parsed = parseIonoMonth(bin);
    if (parsed.month !== m) throw new Error('round-trip failed');

    const name = ionoMonthFileName(m);
    await writeFile(join(outDir, name), bin);
    manifest.files.push({
      month: m,
      file: name,
      bytes: bin.byteLength,
      sha256: createHash('sha256').update(bin).digest('hex'),
    });
    console.log(`wrote public/iono/${name} (${bin.byteLength} bytes)`);
  }
  await writeFile(join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  console.log('wrote public/iono/manifest.json');
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
