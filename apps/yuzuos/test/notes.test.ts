/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createNotesHost, freePath } from '../src/programs/notes.js';

const { spawn } = vi.hoisted(() => ({ spawn: vi.fn(() => ({ once: vi.fn(), unref: vi.fn() })) }));
vi.mock('node:child_process', () => ({ spawn }));

const report = vi.fn();
let folder: string;

const readText = vi.fn(async (): Promise<string | null> => null);
const writeText = vi.fn(async (): Promise<void> => undefined);
const hostOf = (picked: readonly string[] | null = null) =>
  createNotesHost({
    folder: join(folder, 'out'),
    report,
    host: { dialogs: { openPaths: async () => picked }, clipboard: { readText, writeText } },
  });

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'yuzuos-notes-'));
});
afterEach(async () => {
  await rm(folder, { recursive: true, force: true });
  vi.clearAllMocks();
});

describe('files that leave a note', () => {
  it('stay in the folder whatever the note is called', async () => {
    for (const name of ['../../etc/passwd', '/etc/passwd', '..', '', '.profile', 'a\0b.md']) {
      expect(dirname(await freePath(folder, name))).toBe(folder);
    }
  });

  it('never take the place of another file', async () => {
    const host = hostOf();
    await host.save('Tea.md', 'data:text/markdown;base64,MQ==');
    await host.save('Tea.md', 'data:text/markdown;base64,Mg==');
    expect((await readdir(join(folder, 'out'))).toSorted()).toEqual(['Tea 2.md', 'Tea.md']);
    expect(await readFile(join(folder, 'out/Tea.md'), 'utf8')).toBe('1');
  });
});

it('opens what the person picked, and only text where a note is brought in', async () => {
  const paths = [join(folder, 'a.md'), join(folder, 'b.png')];
  await Promise.all(paths.map((path) => writeFile(path, 'x')));
  const host = hostOf(paths);
  expect((await host.open('any')).map(({ name, mime }) => [name, mime])).toEqual([
    ['a.md', 'text/markdown'],
    ['b.png', 'image/png'],
  ]);
  expect((await host.open('text')).map(({ name }) => name)).toEqual(['a.md']);
  expect(await hostOf().open('any')).toEqual([]);
});

it('follows links to pages and letters, and starts nothing else', () => {
  const host = hostOf();
  for (const url of ['file:///etc/passwd', 'javascript:alert(1)', 'steam://run/1', '--help']) {
    host.openLink(url);
  }
  expect(spawn).not.toHaveBeenCalled();
  expect(report).toHaveBeenCalledTimes(4);
  host.openLink('https://example.com/');
  expect(spawn).toHaveBeenCalledWith('xdg-open', ['https://example.com/'], expect.anything());
});

it('reads and writes the clipboard of the window, and says when it cannot', async () => {
  readText.mockResolvedValueOnce('tea');
  const host = hostOf();
  expect(await host.paste?.()).toBe('tea');
  host.copy('cake');
  expect(writeText).toHaveBeenCalledWith('cake');
  writeText.mockRejectedValueOnce(new Error('no window'));
  host.copy('cake');
  await vi.waitFor(() => expect(report).toHaveBeenCalledWith(expect.stringContaining('no window')));
});
