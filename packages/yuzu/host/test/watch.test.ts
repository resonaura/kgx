/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { EventEmitter } from 'node:events';
import type * as fs from 'node:fs';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { watchFolder } from '../src/local/watch.js';

type Tell = (event: 'change' | 'rename', name: string | null) => void;

/** What the system says, which differs between versions of macOS and cannot be asked for. */
const system = vi.hoisted((): { tell: Tell } => ({ tell: () => undefined }));
vi.mock('node:fs', async (original) => ({
  ...(await original<typeof fs>()),
  watch: (_path: string, _options: object, tell: Tell) => {
    system.tell = tell;
    return Object.assign(new EventEmitter(), { close: () => undefined });
  },
}));

let folder: string;
const heard = vi.fn();
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'yz-watch-'));
  heard.mockClear();
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

it.each(['change', 'rename'] as const)('says nothing of the folder itself: %s', (event) => {
  watchFolder(folder, heard);
  system.tell(event, basename(folder));
  expect(heard).not.toHaveBeenCalled();
  system.tell(event, 'file');
  expect(heard).toHaveBeenCalledTimes(1);
});

it('tells of an entry with the name of its folder: made, changed and removed', () => {
  watchFolder(folder, heard);
  const namesake = join(folder, basename(folder));
  writeFileSync(namesake, 'x');
  system.tell('rename', basename(folder));
  system.tell('change', basename(folder));
  rmSync(namesake);
  system.tell('rename', basename(folder));
  expect(heard).toHaveBeenCalledTimes(3);
});

it('tells that the folder is gone, and of what has no name', () => {
  watchFolder(folder, heard);
  system.tell('rename', null);
  rmSync(folder, { recursive: true });
  system.tell('rename', basename(folder));
  expect(heard).toHaveBeenCalledTimes(2);
});
