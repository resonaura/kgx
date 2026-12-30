/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import type { ClientWindowState } from '@kgx/spaces';
import { groupIn, mayRise, programIn, turnOf, Turns } from '../../src/apps/turns.js';

const window = (focused: boolean, minimized: boolean): ClientWindowState => ({
  id: 1,
  kind: 'wayland',
  x: 0,
  y: 0,
  width: 10,
  height: 10,
  focused,
  minimized,
  maximized: false,
  fullscreen: false,
  wantsFrame: false,
});

it('gives the first turn to the program in front and the last to one put away', () => {
  expect(turnOf([])).toBe('waiting');
  expect(turnOf([window(false, true), window(true, false)])).toBe('front');
  expect(turnOf([window(false, true), window(false, false)])).toBe('seen');
  expect(turnOf([window(false, true)])).toBe('away');
});

it('knows only the groups that the shell has made', () => {
  expect(groupIn('0::/user.slice/session-2.scope\n')).toBeUndefined();
  expect(groupIn('0::/a/app-yuzuos-notes-1.1.scope\n')).toBe('/a/app-yuzuos-notes-1.1.scope');
});

it('puts threads back only where it may bring them forward again', () => {
  expect(mayRise('Max nice priority         40                   40\n')).toBe(true);
  expect(mayRise('Max nice priority         0                    0\n')).toBe(false);
});

it('starts in a group and writes there how much the program weighs', async () => {
  const root = mkdtempSync(join(tmpdir(), 'turns-'));
  const group = '/app-yuzuos-notes-1.1.scope';
  for (const dir of ['run/systemd', 'proc/7', `groups${group}`])
    mkdirSync(join(root, dir), { recursive: true });
  for (const file of ['run/systemd/private', 'systemd-run', `groups${group}/cpu.weight`])
    writeFileSync(join(root, file), '');
  mkdirSync(join(root, 'proc/self'));
  writeFileSync(join(root, 'proc/self/limits'), 'Max nice priority 0 0\n');
  writeFileSync(join(root, 'proc/7/cgroup'), `0::${group}\n`);
  const report = vi.fn();
  const runner = join(root, 'systemd-run');
  const turns = new Turns({
    env: { XDG_RUNTIME_DIR: join(root, 'run') },
    report,
    groups: join(root, 'groups'),
    proc: join(root, 'proc'),
    runner,
  });
  const words = turns.command('org.example-No tes', ['notes', '--new']);
  expect(words[0]).toBe(runner);
  expect(words.find((word) => word.startsWith('--unit='))).toMatch(
    /org\.example\\x2dNo\\x20tes-\d+0001\.scope$/,
  );
  const unit = words.find((word) => word.startsWith('--unit='))?.slice('--unit='.length);
  expect(programIn(`0::/app.slice/${unit}\n`)).toBe('org.example-No tes');
  expect(words.slice(-3)).toEqual(['--', 'notes', '--new']);
  turns.give(7, 'away');
  await vi.waitFor(() =>
    expect(readFileSync(join(root, `groups${group}/cpu.weight`), 'utf8')).toBe('30'),
  );
  expect(report).not.toHaveBeenCalled();
});

it('starts a program as it is where there is no manager of groups', () => {
  const turns = new Turns({ env: {}, report: vi.fn() });
  expect(turns.command('notes', ['notes'])).toEqual(['notes']);
});
