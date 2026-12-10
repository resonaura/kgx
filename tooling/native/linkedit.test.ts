import { describe, expect, it } from 'vitest';
import { alignStringTable, layoutOf } from './linkedit.ts';

/** A minimal thin arm64 Mach-O: header, `__LINKEDIT`, `LC_SYMTAB`, string table last. */
function machO(stroff: number, strings: string, signed = false): Buffer {
  const commands = signed ? 3 : 2;
  const header = Buffer.alloc(32);
  header.writeUInt32LE(0xfeedfacf, 0);
  header.writeUInt32LE(commands, 16);
  const segment = Buffer.alloc(72);
  segment.writeUInt32LE(0x19, 0);
  segment.writeUInt32LE(72, 4);
  segment.write('__LINKEDIT', 8, 'latin1');
  segment.writeBigUInt64LE(0x4000n, 32);
  segment.writeBigUInt64LE(BigInt(stroff + strings.length - 0x100), 48);
  const symtab = Buffer.alloc(24);
  symtab.writeUInt32LE(0x2, 0);
  symtab.writeUInt32LE(24, 4);
  symtab.writeUInt32LE(stroff, 16);
  symtab.writeUInt32LE(strings.length, 20);
  const signature = Buffer.alloc(signed ? 16 : 0);
  if (signed) {
    signature.writeUInt32LE(0x1d, 0);
    signature.writeUInt32LE(16, 4);
  }
  const head = Buffer.concat([header, segment, symtab, signature]);
  return Buffer.concat([head, Buffer.alloc(stroff - head.length), Buffer.from(strings, 'latin1')]);
}

describe('alignStringTable', () => {
  it('pads a string table that starts 4 bytes off an 8-byte boundary', () => {
    const input = machO(0x204, '\0_main\0_kgx\0');
    const out = alignStringTable(input);
    expect(out).not.toBeNull();
    if (!out) return;
    const { symtab, linkedit } = layoutOf(out);
    expect(out.readUInt32LE(symtab + 16)).toBe(0x208);
    expect(out.length).toBe(input.length + 4);
    expect(out.subarray(0x208).toString('latin1')).toBe('\0_main\0_kgx\0');
    expect(out.readBigUInt64LE(linkedit + 48)).toBe(input.readBigUInt64LE(linkedit + 48) + 4n);
  });

  it('leaves an aligned image alone', () => {
    expect(alignStringTable(machO(0x200, '\0_a\0'))).toBeNull();
  });

  it('refuses a signed image', () => {
    expect(() => alignStringTable(machO(0x204, '\0_a\0', true))).toThrow(/signature/);
  });
});
