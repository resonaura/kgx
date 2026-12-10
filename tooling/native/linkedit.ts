/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 *
 * macOS 27 dyld refuses to load a Mach-O whose string table is not 8-byte aligned ("mis-aligned
 * LINKEDIT string pool"). Both Apple ld and rust-lld place it right after the indirect symbol
 * table, so an odd indirect-symbol count leaves it 4 bytes off. Until the linker does it, this pads
 * the string table of the built addon, fixes `LC_SYMTAB.stroff` and `__LINKEDIT`, and re-signs
 * ad hoc (the padding invalidates any signature).
 *
 *   node tooling/native/linkedit.ts <file.node>...
 */

import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const MH_MAGIC_64 = 0xfeedfacf;
const LC_SYMTAB = 0x2;
const LC_SEGMENT_64 = 0x19;
const LC_CODE_SIGNATURE = 0x1d;

export interface LinkeditLayout {
  readonly symtab: number;
  readonly linkedit: number;
  readonly signature: boolean;
}

export function layoutOf(data: Buffer): LinkeditLayout {
  if (data.readUInt32LE(0) !== MH_MAGIC_64) throw new Error('not a thin 64-bit Mach-O');
  const ncmds = data.readUInt32LE(16);
  let offset = 32;
  let symtab = -1;
  let linkedit = -1;
  let signature = false;
  for (let i = 0; i < ncmds; i += 1) {
    const cmd = data.readUInt32LE(offset);
    const size = data.readUInt32LE(offset + 4);
    if (cmd === LC_SYMTAB) symtab = offset;
    if (cmd === LC_CODE_SIGNATURE) signature = true;
    if (cmd === LC_SEGMENT_64) {
      const name = data
        .subarray(offset + 8, offset + 24)
        .toString('latin1')
        .replace(/\0+$/, '');
      if (name === '__LINKEDIT') linkedit = offset;
    }
    offset += size;
  }
  if (symtab < 0 || linkedit < 0) throw new Error('no LC_SYMTAB or __LINKEDIT');
  return { symtab, linkedit, signature };
}

/** Returns the padded image, or `null` when the string table is already aligned. */
export function alignStringTable(data: Buffer): Buffer | null {
  const { symtab, linkedit, signature } = layoutOf(data);
  if (signature) throw new Error('remove the code signature first');
  const stroff = data.readUInt32LE(symtab + 16);
  const strsize = data.readUInt32LE(symtab + 20);
  const pad = (8 - (stroff % 8)) % 8;
  if (pad === 0) return null;
  const fileoff = Number(data.readBigUInt64LE(linkedit + 40));
  if (fileoff + Number(data.readBigUInt64LE(linkedit + 48)) !== data.length) {
    throw new Error('__LINKEDIT does not end the file');
  }
  let out: Buffer;
  let next: number;
  if (stroff + strsize === data.length) {
    // Last in the file: shift it by the padding.
    out = Buffer.concat([data.subarray(0, stroff), Buffer.alloc(pad), data.subarray(stroff)]);
    next = stroff + pad;
  } else {
    // Other LINKEDIT data follows it: append an aligned copy and leave the old bytes unused.
    next = Math.ceil(data.length / 8) * 8;
    const strings = data.subarray(stroff, stroff + strsize);
    out = Buffer.concat([data, Buffer.alloc(next - data.length), strings]);
  }
  out.writeUInt32LE(next, symtab + 16);
  const filesize = BigInt(out.length - fileoff);
  out.writeBigUInt64LE(filesize, linkedit + 48);
  const vmsize = out.readBigUInt64LE(linkedit + 32);
  if (filesize > vmsize) out.writeBigUInt64LE((filesize + 0x3fffn) & ~0x3fffn, linkedit + 32);
  return out;
}

function fix(path: string): string {
  execFileSync('codesign', ['--remove-signature', path]);
  const padded = alignStringTable(readFileSync(path));
  if (padded) writeFileSync(path, padded);
  execFileSync('codesign', ['--force', '--sign', '-', path]);
  return padded ? 'padded' : 'already aligned';
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (process.platform !== 'darwin') process.exit(0);
  for (const path of process.argv.slice(2)) console.log(`${path}: ${fix(path)}`);
}
