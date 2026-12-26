/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { spawn } from 'node:child_process';
import { access, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { hasNativeTestRenderer } from '@kgx/react/testing';
import { openNotesData } from '@kgx/yuzu-data';
import { parseManifest } from '@kgx/yuzu-registry';
import { buildBundle } from '../build/bundle.js';
import { notesFile } from '../src/apps/folders.js';
import { runAlone } from '../src/host/alone.js';
import { bundleAround, hostPlace } from '../src/host/place.js';

const here = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

let folder = '';
beforeAll(async () => {
  folder = await realpath(await mkdtemp(join(tmpdir(), 'al-')));
});
afterAll(() => rm(folder, { recursive: true, force: true }));

const run = async (command: string, args: readonly string[], cwd = folder) => {
  const child = spawn(command, args, {
    cwd,
    env: { PATH: process.env.PATH, HOME: folder, YUZU_LOG: join(folder, 'log') },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  let said = '';
  child.stdout.on('data', (part) => (said += String(part)));
  const code = new Promise<number | null>((done) => child.once('close', done));
  return { child, code, said: () => said };
};

it('finds the host that a bundle brings, and the bundle around a host', async () => {
  expect(hostPlace('Linux', 'x86_64')).toBe('Contents/Frameworks/Linux-x86_64/yuzu-host');
  const app = '/a/My App.app';
  for (const place of [hostPlace('Linux', 'aarch64'), hostPlace('Darwin', 'arm64')])
    expect(bundleAround(join(app, place))).toBe(app);
  expect(bundleAround('/usr/bin/bun')).toBeUndefined();
  expect(bundleAround('/a.app/bin/yuzu-host')).toBeUndefined();
});

it('starts by its own host where there is one, and else by that of the system', async () => {
  const host = join(folder, 'host');
  await writeFile(host, '#!/bin/sh\necho "own $1"\n', { mode: 0o755 });
  const bin = join(folder, 'bin');
  await mkdir(bin);
  await writeFile(join(bin, 'yuzu-host'), '#!/bin/sh\necho "system $1 $2"\n', { mode: 0o755 });
  const source = here('../programs/calculator');
  const whole = await buildBundle({ source, out: join(folder, 'whole'), host });
  await access(join(whole, hostPlace()));
  const icon = await readFile(join(whole, 'Contents/Resources/AppIcon.icns'));
  expect(icon.toString('latin1', 0, 4)).toBe('icns');
  expect(icon.readUInt32BE(4)).toBe(icon.length);
  // The launcher is for Linux; `uname` stands in for it here. The bundle has the host of the
  // machine that built it, so the machine that starts it is one of another kind.
  await writeFile(join(bin, 'uname'), '#!/bin/sh\n[ "$1" = -s ] && echo Linux || echo riscv64\n', {
    mode: 0o755,
  });
  const start = async (bundle: string) => {
    const { code, said } = await run('/bin/sh', [
      '-c',
      `PATH="${bin}:$PATH" "${bundle}/Contents/Linux/launch" "a b"`,
    ]);
    expect(await code).toBe(0);
    return said();
  };
  expect(await start(whole)).toBe(`system ${whole} a b\n`);
  const own = join(whole, hostPlace('Linux', 'riscv64'));
  await mkdir(join(own, '..'), { recursive: true });
  await writeFile(own, await readFile(host), { mode: 0o755 });
  expect(await start(whole)).toBe('own a b\n');
});

it('says that a part of the shell does not run without it', async () => {
  const report = vi.fn();
  for (const name of ['settings', 'files']) {
    const manifest = parseManifest(await readFile(here(`../programs/${name}/Yuzu.toml`), 'utf8'));
    const store = { load: () => null, save: vi.fn() };
    await expect(runAlone({ manifest, files: [], store, env: {}, report })).rejects.toThrow(
      'does not run without it',
    );
  }
});

it.runIf(hasNativeTestRenderer)(
  'runs on another desktop, once, and takes files from later starts',
  async () => {
    const bundle = await buildBundle({ source: here('../programs/notes'), out: folder });
    const start = (...files: string[]) =>
      run('bun', ['--conditions=development', here('fixtures/host.tsx'), bundle, ...files]);
    await writeFile(join(folder, 'later.txt'), 'From a later start');
    const first = await start();
    const log = () => readFile(join(folder, 'log'), 'utf8').catch(() => '');
    await vi.waitFor(async () => expect(await log()).toContain('"shown"'), {
      timeout: 60_000,
      interval: 100,
    });
    const second = await start('later.txt');
    expect(await second.code).toBe(0);
    await vi.waitFor(() => {
      const data = openNotesData({ file: notesFile({ HOME: folder }), readOnly: true });
      const found = data.search('later start', 5);
      data.close();
      expect(found).toHaveLength(1);
    }, 15_000);
    first.child.kill('SIGTERM');
    expect(await first.code).toBe(0);
    expect((await log()).match(/"shown"/g)).toHaveLength(1);
  },
  120_000,
);
