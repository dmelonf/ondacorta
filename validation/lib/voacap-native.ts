/**
 * VOACAP's own antenna models for the schedule's (HFCC) designations: HFBC84 type 5 (horizontal
 * log periodic) for LPH, type 7 (horizontal rhombic) for RH, with the maximum gains (D_Gains) that
 * VOACAP's antenna editor computes, here from voacapl's own routines
 * (validation/voacap-antennas/dgains.for, built by build-dgains.sh).
 */
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** VOACAP antenna file (types 5 and 7) for an HFCC designation; null for any other type. */
export function voacapNativeFile(designation: string): { name: string; type: number; params: string[] } | null {
  const num = '([\\d.]+)';
  let m = new RegExp(`^LPH${num}/${num}/${num}/${num}/${num}/${num}/${num}$`).exec(designation);
  if (m) {
    // BS.705-2: N/L/h1/hN/l1/lN/Z with l1, lN the half-lengths of the shortest and longest
    // elements (as antenna-pattern.ts reads them). VOACAP's type 5 takes the full lengths (it
    // halves them in antinit2), then the distance between the shortest and longest elements'
    // centres (the boom), their heights and the feeder impedance.
    const [n, boom, h1, hN, l1, lN, z] = m.slice(1).map(Number);
    return {
      name: `LPH${n}`,
      type: 5,
      params: [
        `${String(n).padStart(4)}    [ 6] # Elements....:`,
        `${(2 * l1).toFixed(2).padStart(6)}  [ 7] Shortest Elem.:`,
        `${(2 * lN).toFixed(2).padStart(6)}  [ 8] Longest  Elem.:`,
        `${boom.toFixed(2).padStart(6)}  [ 9] S/L Center Dis:`,
        `${h1.toFixed(2).padStart(6)}  [10] Shrtest Height:`,
        `${hN.toFixed(2).padStart(6)}  [11] Longest Height:`,
        `${z.toFixed(1).padStart(6)}  [12] Feeder Impedan:`,
      ],
    };
  }
  m = new RegExp(`^RH${num}/${num}/${num}$`).exec(designation);
  if (m) {
    // BS.705-2: RH l/γ/h, leg length, half the obtuse angle, height.
    const [l, gamma, h] = m.slice(1).map(Number);
    return {
      name: `RH${l}`,
      type: 7,
      params: [`${l.toFixed(2).padStart(6)}  [ 6] Rhombus Length:`, `${h.toFixed(2).padStart(6)}  [ 7] Ht. abv Ground:`, `${gamma.toFixed(2).padStart(6)}  [ 8] 1/2 obtuse ang:`],
    };
  }
  return null;
}

/** Write the file without gains, compute VOACAP's D_Gains with dgains, append them. */
export function writeNativeFile(dgains: string, dir: string, file: string, designation: string): number[] {
  const f = voacapNativeFile(designation);
  if (!f) throw new Error(`${designation}: not a VOACAP type 5 or 7 designation`);
  const n = 5 + f.params.length;
  const head = [
    `${designation.slice(0, 16).padEnd(16)}:HFCC ${designation} (VOACAP type ${String(f.type).padStart(2, '0')})`,
    `${String(n).padStart(2)}    ${n} parameters`,
    '  0.00  [ 1] Max Gain dBi..:',
    `${String(f.type).padStart(4)}    [ 2] Antenna Type..:`,
    // Ground of BS.705-2 and of antenna-pattern.ts: relative permittivity 4, 0.01 S/m.
    '   4    [ 3] Dielectric....:',
    '.01000  [ 4] Conductivity..:',
    '10.000  [ 5] Operating Freq:',
    ...f.params,
  ].join('\n');
  const path = join(dir, file);
  writeFileSync(path, `${head}\n`);
  const out = execFileSync(dgains, [path], { encoding: 'utf8' });
  const lines = out.split('\n').filter((l) => l.startsWith('D_Gains'));
  if (lines.length !== 3) throw new Error(`dgains: unexpected output for ${designation}`);
  writeFileSync(path, `${head}\n${lines.join('\n')}\n`);
  return lines.flatMap((l) => l.slice(10).match(/.{6}/g)!.map(Number));
}
