/* SPDX-License-Identifier: Apache-2.0. */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  LANG_EN_US,
  RT,
  buildIcons,
  parseIdentity,
  peChecksum,
  readPeResources,
  readRes,
  resourceScript,
  versionResource,
  windowsResources,
  writeRes,
  writeResourceDll,
  type Resource,
} from '../src/index.js';

const LOGO = new URL('../../../../assets/brand/kgx.png', import.meta.url);
const dir = mkdtempSync(join(tmpdir(), 'kgx-resource-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const tool = (path: string) => (existsSync(path) ? path : undefined);
const llvmRc = tool('/opt/homebrew/opt/llvm/bin/llvm-rc');
const llvmReadobj = tool('/opt/homebrew/opt/llvm/bin/llvm-readobj');
const llvmCvtres = tool('/opt/homebrew/opt/llvm/bin/llvm-cvtres');

const identity = parseIdentity({
  name: 'Notes & Sketches',
  shortName: 'Notes',
  id: 'com.example.notes',
  version: '1.4.2-beta.1',
  build: 37,
  description: 'Write "anything"',
  creator: 'Example Studio',
  copyright: 'Copyright © 2026 Example Studio',
});

const icons = buildIcons({ png: readFileSync(LOGO) });

describe('Windows binary resources (.res)', () => {
  it('round-trips icons, version, manifest and string keys', () => {
    const manifest = '<?xml version="1.0" encoding="UTF-8"?><assembly/>';
    const input: Resource[] = [
      ...windowsResources(identity, {
        fileName: 'notes.exe',
        icons: [icons.ico, icons.ico],
        manifest,
      }),
      {
        type: 'CUSTOM',
        name: 'note_data',
        language: LANG_EN_US,
        data: new TextEncoder().encode('hello'),
      },
    ];
    const res = writeRes(input);
    const out = readRes(res);
    expect(out).toHaveLength(input.length);
    for (let i = 0; i < input.length; i += 1) {
      const want = input[i]!;
      const got = out[i]!;
      expect(got.type).toBe(typeof want.type === 'string' ? want.type.toUpperCase() : want.type);
      expect(got.name).toBe(typeof want.name === 'string' ? want.name.toUpperCase() : want.name);
      expect(got.language).toBe(want.language);
      expect(got.data).toEqual(want.data);
    }
    const groups = out.filter((r) => r.type === RT.groupIcon);
    expect(groups.map((r) => r.name)).toEqual([1, 2]);
    // Group 2's first RT_ICON id follows immediately after group 1's images.
    const perGroup = out.filter((r) => r.type === RT.icon).length / 2;
    const secondDir = new DataView(groups[1]!.data.buffer, groups[1]!.data.byteOffset);
    expect(secondDir.getUint16(6 + 12, true)).toBe(perGroup + 1);
  });

  it.skipIf(!llvmRc)('matches llvm-rc output resource for resource', () => {
    writeFileSync(join(dir, 'app.ico'), icons.ico);
    writeFileSync(join(dir, 'doc.ico'), icons.ico);
    const script = resourceScript(identity, 'notes.exe', ['app.ico', 'doc.ico']);
    writeFileSync(join(dir, 'app.rc'), script);
    execFileSync(llvmRc!, ['/FO', join(dir, 'rc.res'), join(dir, 'app.rc')]);

    const ours = readRes(
      writeRes(
        windowsResources(identity, { fileName: 'notes.exe', icons: [icons.ico, icons.ico] }),
      ),
    );
    const theirs = readRes(readFileSync(join(dir, 'rc.res')));

    expect(ours.length).toBe(theirs.length);
    for (let i = 0; i < theirs.length; i += 1) {
      expect(ours[i]?.type, `entry ${i} type`).toBe(theirs[i]?.type);
      expect(ours[i]?.name, `entry ${i} name`).toBe(theirs[i]?.name);
      expect(ours[i]?.language, `entry ${i} lang`).toBe(theirs[i]?.language);
      expect(ours[i]?.data, `entry ${i} (${ours[i]?.type}/${ours[i]?.name})`).toEqual(
        theirs[i]?.data,
      );
    }
  });

  it.skipIf(!llvmCvtres)('is accepted by llvm-cvtres for linking into an x86 executable', () => {
    const resPath = join(dir, 'ours.res');
    const objPath = join(dir, 'ours.obj');
    writeFileSync(
      resPath,
      writeRes(
        windowsResources(identity, {
          fileName: 'notes.exe',
          icons: [icons.ico],
          manifest: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><assembly/>',
        }),
      ),
    );
    execFileSync(llvmCvtres!, ['/MACHINE:X86', `/OUT:${objPath}`, resPath]);
    expect(existsSync(objPath)).toBe(true);
  });

  it('rejects non-.res and truncated inputs', () => {
    expect(() => readRes(new Uint8Array(10))).toThrow(/truncated|Not a 32-bit/);
    expect(() => readRes(new Uint8Array(64))).toThrow('Not a 32-bit .res file.');
  });
});

describe('resource-only Windows DLL', () => {
  it('round-trips icons, version and Unicode string keys with a valid PE checksum', () => {
    const resources: Resource[] = [
      ...windowsResources(identity, { fileName: 'icons.dll', icons: [icons.ico, icons.ico] }),
      {
        type: 'DATA',
        name: 'straße',
        language: LANG_EN_US,
        data: Uint8Array.of(1, 2, 3, 4),
      },
    ];
    const dll = writeResourceDll(resources, { imageVersion: [1, 4] });
    const view = new DataView(dll.buffer);
    const pe = view.getUint32(0x3c, true);
    expect(view.getUint32(pe + 4 + 20 + 64, true)).toBe(peChecksum(dll));

    const out = readPeResources(dll);
    expect(out).toHaveLength(resources.length);
    const custom = out.find((r) => r.type === 'DATA');
    expect(custom?.name).toBe('STRASSE');
    expect(custom?.data).toEqual(Uint8Array.of(1, 2, 3, 4));

    const version = out.find((r) => r.type === RT.version && r.name === 1);
    expect(version?.data).toEqual(versionResource(identity, 'icons.dll'));
    expect(out.filter((r) => r.type === RT.groupIcon).map((r) => r.name)).toEqual([1, 2]);
  });

  it.skipIf(!llvmReadobj)('is parsed cleanly by llvm-readobj with headers and resources', () => {
    const dllPath = join(dir, 'icons.dll');
    const resources = windowsResources(identity, {
      fileName: 'icons.dll',
      icons: [icons.ico, icons.ico],
    });
    writeFileSync(dllPath, writeResourceDll(resources, { imageVersion: [1, 4] }));

    const output = execFileSync(
      llvmReadobj!,
      ['--file-headers', '--sections', '--coff-resources', dllPath],
      { encoding: 'utf8' },
    );
    expect(output).toContain('Machine: IMAGE_FILE_MACHINE_I386');
    expect(output).toContain('IMAGE_FILE_DLL');
    expect(output).toContain('MajorSubsystemVersion: 4');
    expect(output).toContain('MinorSubsystemVersion: 0');
    expect(output).toContain('Name: .rsrc');
    expect(output).toContain('Type: ICON (ID 3)');
    expect(output).toContain('Type: GROUP_ICON (ID 14)');
    expect(output).toContain('Type: VERSIONINFO (ID 16)');
    expect(output).toContain('Number of String Entries: 0');
  });

  it('handles empty resources and rejects duplicates or invalid PE files', () => {
    const empty = writeResourceDll([]);
    expect(readPeResources(empty)).toEqual([]);
    const dup: Resource = { type: 10, name: 1, language: LANG_EN_US, data: Uint8Array.of(0) };
    expect(() => writeResourceDll([dup, dup])).toThrow('appears twice');
    expect(() => readPeResources(Uint8Array.of(0, 1, 2, 3))).toThrow('Not a PE file');
  });
});
