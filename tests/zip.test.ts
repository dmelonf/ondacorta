import { crc32, deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { readZip } from '../scripts/lib/zip';

/** A ZIP archive with the given files, the first stored and the rest deflated. */
function makeZip(files: [string, string][]): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  files.forEach(([name, text], i) => {
    const data = Buffer.from(text, 'latin1');
    const method = i === 0 ? 0 : 8;
    const body = method === 0 ? data : deflateRawSync(data);
    const nameBuf = Buffer.from(name, 'latin1');
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(crc32(data), 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(crc32(data), 16);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBuf, body);
    centrals.push(central, nameBuf);
    offset += 30 + nameBuf.length + body.length;
  });
  const cd = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, eocd]);
}

describe('ZIP reader', () => {
  it('reads stored and deflated files', () => {
    const files = readZip(makeZip([['site.txt', 'BEI Beijing\r\n'], ['B26all00.TXT', '; B26 ALL\r\n'.repeat(50)]]));
    expect([...files.keys()]).toEqual(['site.txt', 'B26all00.TXT']);
    expect(files.get('site.txt')!.toString('latin1')).toBe('BEI Beijing\r\n');
    expect(files.get('B26all00.TXT')!.toString('latin1')).toBe('; B26 ALL\r\n'.repeat(50));
  });

  it('rejects damaged archives', () => {
    expect(() => readZip(Buffer.from('not a zip file at all, just some text'))).toThrow(/not a ZIP/);
    const zip = makeZip([['a.txt', 'hello']]);
    zip[30 + 'a.txt'.length] ^= 0xff; // corrupt the stored data
    expect(() => readZip(zip)).toThrow(/CRC/);
  });
});
