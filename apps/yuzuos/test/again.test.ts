/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { spawn } from 'node:child_process';
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const COMMAND = fileURLToPath(new URL('../bin/yuzuos', import.meta.url));
let folder = '';
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'again-'));
});
afterEach(() => rm(folder, { recursive: true, force: true }));

/** Runs the command over a shell that is only a script. */
async function run(script: string) {
  const shell = join(folder, 'shell');
  await writeFile(shell, `#!/bin/sh\n${script}`);
  await chmod(shell, 0o755);
  const child = spawn(COMMAND, ['--nested'], {
    env: { ...process.env, YUZU_SHELL: shell, LOG: join(folder, 'log') },
    stdio: 'ignore',
  });
  const code = new Promise<number | null>((done) => child.once('exit', done));
  return { child, code };
}
const log = () => readFile(join(folder, 'log'), 'utf8').catch(() => '');

it('starts the shell again only when it asks for that', async () => {
  const { code } = await run(
    'echo "$YUZU_RESTARTS $1" >> "$LOG"\n[ "$(wc -l < "$LOG")" -lt 3 ] && exit 75\nexit 4\n',
  );
  expect(await code).toBe(4);
  expect(await log()).toBe('1 --nested\n'.repeat(3));
});

it('passes a signal on, and waits until the shell has closed its programs', async () => {
  const { child, code } = await run(
    'trap \'sleep 0.3; echo saved >> "$LOG"; exit 0\' TERM\necho up >> "$LOG"\nwhile :; do sleep 0.05; done\n',
  );
  await vi.waitFor(async () => expect(await log()).toBe('up\n'), 5000);
  child.kill('SIGTERM');
  expect(await code).toBe(0);
  expect(await log()).toBe('up\nsaved\n');
});
