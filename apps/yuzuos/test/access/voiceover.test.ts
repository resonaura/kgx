/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { VoiceOverStore } from '@kgx/desktop';
import { cuesOn } from '../../src/services/access/voiceover.js';
import { openShared } from '../../src/services/store.js';

let folder = '';
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'voiceover-'));
});
afterEach(() => rm(folder, { recursive: true, force: true }));

async function tool(name: string, script: string): Promise<void> {
  const path = join(folder, name);
  await writeFile(path, `#!/bin/sh\n${script}\n`);
  await chmod(path, 0o755);
}

it('plays a sound at its place and to the wished speakers', async () => {
  const report = vi.fn();
  const env = { PATH: folder, XDG_CACHE_HOME: join(folder, 'cache') };
  expect(await cuesOn(env, report), 'there is no player').toBeUndefined();
  const log = join(folder, 'log');
  await tool('pw-play', `echo "$@" >> "${log}"`);
  await tool('pactl', `echo '[{"name":"hdmi","description":"Screen"}]'`);
  const cues = await cuesOn(env, report);
  cues?.play('move', { pan: -0.52, output: 'hdmi' });
  const said = await vi.waitFor(() => readFile(log, 'utf8'));
  const path = /^--target hdmi (.*move-0\.5\.wav)$/m.exec(said)?.[1] ?? '';
  expect((await readFile(path)).subarray(0, 4).toString()).toBe('RIFF');
  expect(await cues?.outputs?.()).toEqual([{ id: 'hdmi', name: 'Screen' }]);
  expect(report).not.toHaveBeenCalled();
});

it('has the same settings in the shell and in the program', async () => {
  const report = vi.fn();
  const file = join(folder, 'config/voiceover.json');
  const [shell, program] = [0, 1].map(() => new VoiceOverStore(openShared(file, report)));
  if (!shell || !program) throw new Error('no stores');
  // The system tells of the folder that is watched only a moment later.
  await new Promise((done) => setTimeout(done, 100));
  program.change({ on: true, rate: 70 });
  await vi.waitFor(() => expect(shell.state()).toMatchObject({ on: true, rate: 70 }), 3_000);
  shell.toggle();
  await vi.waitFor(() => expect(program.state().on).toBe(false), 3_000);
  expect(report).not.toHaveBeenCalled();
});
