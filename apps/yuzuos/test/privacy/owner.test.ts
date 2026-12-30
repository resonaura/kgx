/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { mirrored } from '../../src/services/camfx/preview.js';
import { programOf } from '../../src/services/privacy/owner.js';
import { CameraHolders } from '../../src/services/privacy/probes.js';

const known = [
  { id: 'com.kazumigx.yuzuos.magnifier', path: '/apps/Magnifier.app' },
  { id: 'org.example.Meet', path: '/usr/share/applications/meet.desktop' },
];

function processes(all: Readonly<Record<number, Readonly<Record<string, string>>>>): string {
  const root = mkdtempSync(join(tmpdir(), 'proc-'));
  for (const [pid, files] of Object.entries(all)) {
    mkdirSync(join(root, pid));
    for (const [name, text] of Object.entries(files)) writeFileSync(join(root, pid, name), text);
  }
  return root;
}

it('knows the program that a tool works for', () => {
  const proc = processes({
    9: {
      cgroup: '0::/session.scope\n',
      cmdline: 'ffmpeg\0-i\0',
      status: 'Name:\tffmpeg\nPPid:\t8\n',
    },
    8: {
      cgroup: '0::/session.scope\n',
      cmdline: 'bun\0/apps/Magnifier.app\0',
      status: 'PPid:\t1\n',
    },
    7: { cgroup: '0::/app.slice/app-yuzuos-org.example.Meet-550003.scope\n', cmdline: 'meet\0' },
    6: { cgroup: '0::/session.scope\n', cmdline: 'other\0', status: 'PPid:\t1\n' },
  });
  expect(programOf(9, known, proc)).toBe('com.kazumigx.yuzuos.magnifier');
  expect(programOf(7, known, proc)).toBe('org.example.Meet');
  expect(programOf(6, known, proc)).toBeUndefined();
  expect(programOf(5, known, proc)).toBeUndefined();
});

it('looks through the processes only when the camera is open', async () => {
  const proc = processes({ 40: { comm: 'cheese\n' } });
  const [dev, sys] = [mkdtempSync(join(tmpdir(), 'dev-')), mkdtempSync(join(tmpdir(), 'sys-'))];
  writeFileSync(join(dev, 'video0'), '');
  const driver = join(sys, 'video0/device/driver/module');
  mkdirSync(driver, { recursive: true });
  mkdirSync(join(proc, '40/fd'));
  symlinkSync('/dev/video0', join(proc, '40/fd/5'));
  writeFileSync(join(sys, 'video0/name'), 'FaceTime HD: FaceTime\n');
  const holders = new CameraHolders(proc, dev, sys);
  writeFileSync(join(driver, 'refcnt'), '0\n');
  expect(await holders.look()).toEqual([]);
  writeFileSync(join(driver, 'refcnt'), '1\n');
  const hit = { pid: 40, comm: 'cheese', device: '/dev/video0', name: 'FaceTime HD' };
  expect(await holders.look()).toEqual([hit]);
});

it('shows the camera as a mirror, without bars', () => {
  const pixels = new Uint8ClampedArray([1, 2, 3, 4].flatMap((value) => [value, 0, 0, 255]));
  const seen = mirrored({ width: 4, height: 1, pixels }, 2, 1);
  expect([seen.pixels[0], seen.pixels[4]]).toEqual([3, 2]);
});
