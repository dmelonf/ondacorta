// -----------------------------------------------------------------------------
// TypeScript port of DVOACAP (data layout of DVoaData/Coeff*.dat and FOF2CCIR*.dat, as read by FrMaps.pas).
//
// DVOACAP - an HF propagation prediction engine based on the VOACAP algorithms.
// Copyright (C) 2013-2025 Alex Shovkoplyas, VE3NEA.
// Distributed under the MIT License (https://github.com/VE3NEA/DVOACAP).
// Translated to TypeScript for the Onda Corta project; numerical behaviour is
// kept identical to the original. See THIRD_PARTY_NOTICES.md for the license.
// -----------------------------------------------------------------------------

/**
 * Monthly ionospheric and noise coefficients used by the engine.
 *
 * Binary file layout of public/iono/monthMM.bin (all little-endian):
 *
 *   offset  size   content
 *   0       4      magic "DVOA" (0x44 0x56 0x4F 0x41)
 *   4       2      uint16 format version (1)
 *   6       2      uint16 month (1..12)
 *   8       4      uint32 size of the COEFF block in bytes (38480)
 *   12      4      uint32 size of the FOF2CCIR block in bytes (7904)
 *   16      38480  COEFF block: byte-for-byte copy of DVoaData/CoeffMM.dat
 *   38496   7904   FOF2CCIR block: byte-for-byte copy of DVoaData/FOF2CCIRMM.dat
 *
 * The COEFF block is a sequence of row-major arrays in the order read by
 * TFourierMaps.LoadCoeffResource (int32 for IKIM, float32 for everything else):
 *
 *   IKIM   int32  [6][10]        index limits of the variable maps (+ number of time harmonics)
 *   DUD    f32    [5][12][5]     atmospheric-noise decile/variability polynomials
 *   FAM    f32    [12][2][7]     atmospheric-noise frequency-dependence polynomials
 *   SYS    f32    [6][16][9]     excessive system loss (auroral/other) tables
 *   FAKP   f32    [6][16][29]    1-MHz atmospheric noise maps, 6 local-time blocks
 *   FAKABP f32    [6][2]         noise map normalisation
 *   XFM3CF f32    [2][49][9]     M(3000)F2 map coefficients, SSN 0 and 100
 *   ANEW   f32    [3]            foF1 coefficients
 *   BNEW   f32    [3]
 *   ACHI   f32    [2]            F1 maximum zenith angle coefficients
 *   BCHI   f32    [2]
 *   FAKMAP f32    [16][29]       land/sea map
 *   ABMAP  f32    [3][2]         land/sea and YmF2 map normalisation
 *   F2D    f32    [6][6][16]     F2 MUF decile ratios
 *   PERR   f32    [6][4][9]      prediction errors of the system loss
 *   XESMCF f32    [2][61][7]     foEs median map
 *   XPMAP  f32    [2][16][29]    YmF2 (F2 semi-thickness ratio) map
 *   XESLCF f32    [2][55][5]     foEs decile maps (see the note in frmaps.ts)
 *   XESUCF f32    [2][55][5]
 *   XERCOF f32    [2][22][9]     foE map
 *
 * The FOF2CCIR block holds XF2COF f32 [2][76][13]: the CCIR (Oslo) foF2 map
 * coefficients for SSN 0 and 100.
 */
export interface IonoMonthData {
  month: number;
  ikim: Int32Array; // [6][10]
  dud: Float64Array; // [5][12][5]
  fam: Float64Array; // [12][2][7]
  sys: Float64Array; // [6][16][9]
  fakp: Float64Array; // [6][16][29]
  fakabp: Float64Array; // [6][2]
  xfm3cf: Float64Array; // [2][49][9]
  anew: Float64Array; // [3]
  bnew: Float64Array; // [3]
  achi: Float64Array; // [2]
  bchi: Float64Array; // [2]
  fakmap: Float64Array; // [16][29]
  abmap: Float64Array; // [3][2]
  f2d: Float64Array; // [6][6][16]
  perr: Float64Array; // [6][4][9]
  xesmcf: Float64Array; // [2][61][7]
  xpmap: Float64Array; // [2][16][29]
  xeslcf: Float64Array; // [2][55][5]
  xesucf: Float64Array; // [2][55][5]
  xercof: Float64Array; // [2][22][9]
  xf2cof: Float64Array; // [2][76][13]
}

export const IONO_MAGIC = 'DVOA';
export const IONO_FORMAT_VERSION = 1;
export const IONO_HEADER_BYTES = 16;
export const COEFF_BLOCK_BYTES = 38480;
export const FOF2_BLOCK_BYTES = 7904;
export const IONO_FILE_BYTES = IONO_HEADER_BYTES + COEFF_BLOCK_BYTES + FOF2_BLOCK_BYTES;

/** Element counts of the arrays in the COEFF block, in file order. */
const COEFF_LAYOUT: readonly [keyof IonoMonthData, number][] = [
  ['ikim', 6 * 10],
  ['dud', 5 * 12 * 5],
  ['fam', 12 * 2 * 7],
  ['sys', 6 * 16 * 9],
  ['fakp', 6 * 16 * 29],
  ['fakabp', 6 * 2],
  ['xfm3cf', 2 * 49 * 9],
  ['anew', 3],
  ['bnew', 3],
  ['achi', 2],
  ['bchi', 2],
  ['fakmap', 16 * 29],
  ['abmap', 3 * 2],
  ['f2d', 6 * 6 * 16],
  ['perr', 6 * 4 * 9],
  ['xesmcf', 2 * 61 * 7],
  ['xpmap', 2 * 16 * 29],
  ['xeslcf', 2 * 55 * 5],
  ['xesucf', 2 * 55 * 5],
  ['xercof', 2 * 22 * 9],
];

/**
 * Parse the raw DVOACAP data blocks (CoeffMM.dat and FOF2CCIRMM.dat contents).
 * Used by the build script and by parseIonoMonth().
 */
export function parseRawBlocks(month: number, coeff: DataView, fof2: DataView): IonoMonthData {
  if (coeff.byteLength !== COEFF_BLOCK_BYTES) {
    throw new Error(`COEFF block must be ${COEFF_BLOCK_BYTES} bytes, got ${coeff.byteLength}`);
  }
  if (fof2.byteLength !== FOF2_BLOCK_BYTES) {
    throw new Error(`FOF2CCIR block must be ${FOF2_BLOCK_BYTES} bytes, got ${fof2.byteLength}`);
  }
  const out: Partial<Record<keyof IonoMonthData, unknown>> = { month };
  let pos = 0;
  for (const [name, count] of COEFF_LAYOUT) {
    if (name === 'ikim') {
      const a = new Int32Array(count);
      for (let i = 0; i < count; i++, pos += 4) a[i] = coeff.getInt32(pos, true);
      out[name] = a;
    } else {
      const a = new Float64Array(count);
      for (let i = 0; i < count; i++, pos += 4) a[i] = coeff.getFloat32(pos, true);
      out[name] = a;
    }
  }
  if (pos !== COEFF_BLOCK_BYTES) throw new Error('COEFF layout mismatch');
  const f2 = new Float64Array(2 * 76 * 13);
  for (let i = 0; i < f2.length; i++) f2[i] = fof2.getFloat32(i * 4, true);
  out.xf2cof = f2;
  return out as unknown as IonoMonthData;
}

/** Parse one public/iono/monthMM.bin file (works with fetch() buffers and Node Buffers). */
export function parseIonoMonth(buffer: ArrayBuffer | ArrayBufferView): IonoMonthData {
  const view =
    buffer instanceof ArrayBuffer
      ? new DataView(buffer)
      : new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  if (view.byteLength < IONO_HEADER_BYTES) throw new Error('Ionospheric data file is too short');
  const magic = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
  if (magic !== IONO_MAGIC) throw new Error('Not an ionospheric coefficient file (bad magic)');
  const version = view.getUint16(4, true);
  if (version !== IONO_FORMAT_VERSION) throw new Error(`Unsupported ionospheric data version ${version}`);
  const month = view.getUint16(6, true);
  if (month < 1 || month > 12) throw new Error(`Invalid month ${month}`);
  const coeffBytes = view.getUint32(8, true);
  const fof2Bytes = view.getUint32(12, true);
  if (coeffBytes !== COEFF_BLOCK_BYTES || fof2Bytes !== FOF2_BLOCK_BYTES) {
    throw new Error('Unexpected block sizes in ionospheric data file');
  }
  if (view.byteLength !== IONO_FILE_BYTES) throw new Error('Ionospheric data file has the wrong size');
  const coeff = new DataView(view.buffer, view.byteOffset + IONO_HEADER_BYTES, COEFF_BLOCK_BYTES);
  const fof2 = new DataView(view.buffer, view.byteOffset + IONO_HEADER_BYTES + COEFF_BLOCK_BYTES, FOF2_BLOCK_BYTES);
  return parseRawBlocks(month, coeff, fof2);
}

/** Build a monthMM.bin file from the raw DVOACAP blocks (used by scripts/build-iono-data.ts). */
export function encodeIonoMonth(month: number, coeff: Uint8Array, fof2: Uint8Array): Uint8Array {
  if (coeff.byteLength !== COEFF_BLOCK_BYTES || fof2.byteLength !== FOF2_BLOCK_BYTES) {
    throw new Error('Raw DVOACAP blocks have unexpected sizes');
  }
  const out = new Uint8Array(IONO_FILE_BYTES);
  const view = new DataView(out.buffer);
  for (let i = 0; i < 4; i++) out[i] = IONO_MAGIC.charCodeAt(i);
  view.setUint16(4, IONO_FORMAT_VERSION, true);
  view.setUint16(6, month, true);
  view.setUint32(8, COEFF_BLOCK_BYTES, true);
  view.setUint32(12, FOF2_BLOCK_BYTES, true);
  out.set(coeff, IONO_HEADER_BYTES);
  out.set(fof2, IONO_HEADER_BYTES + COEFF_BLOCK_BYTES);
  return out;
}

/** File name of the month data relative to the iono data directory. */
export function ionoMonthFileName(month: number): string {
  return `month${String(month).padStart(2, '0')}.bin`;
}
