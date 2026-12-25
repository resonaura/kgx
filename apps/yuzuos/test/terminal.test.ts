/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';
import { openPty, programEnvironment } from '../src/services/terminal.js';

const run = promisify(execFile);
const RUNTIME = await run('bun', ['--version']).then(
  () => true,
  () => false,
);

it.skipIf(!RUNTIME)(
  'runs a real shell, with its signals, its size and its jobs',
  async () => {
    const script = fileURLToPath(new URL('fixtures/pty.ts', import.meta.url));
    const { stdout } = await run('bun', ['--conditions=development', script], { timeout: 25_000 });
    expect(JSON.parse(stdout)).toEqual({
      first: [true, true],
      idle: null,
      interrupted: true,
      end: { code: 3 },
      command: { code: 0 },
      words: true,
      closed: { code: 129, signal: 'SIGHUP' },
      missing: 'failed',
    });
  },
  30_000,
);

it('says so where no terminal can be opened', async () => {
  const pty = openPty({ cols: 80, rows: 24, onData: () => undefined }, { env: {}, home: '/' });
  await expect(pty.done).rejects.toThrow('opens no terminals');
});

it('leaves out what another terminal has said of itself', () => {
  expect(programEnvironment({ HOME: '/h', COLUMNS: '9', TERM: 'dumb' })).toEqual({
    HOME: '/h',
    TERM: 'xterm-256color',
    COLORTERM: 'truecolor',
    TERM_PROGRAM: 'yuzuos-terminal',
  });
});
