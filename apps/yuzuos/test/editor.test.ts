/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LocalFiles } from '@kgx/yuzu-host/node';
import { createEditorHost } from '../src/programs/editor.js';
import { openLink } from '../src/services/links.js';

const { spawn } = vi.hoisted(() => ({ spawn: vi.fn(() => ({ once: vi.fn(), unref: vi.fn() })) }));
vi.mock('node:child_process', () => ({ spawn }));

const report = vi.fn();
let folder: string;

const readText = vi.fn(async (): Promise<string | null> => 'pasted');
const writeText = vi.fn(async (): Promise<void> => undefined);

const hostOf = (picked: readonly string[] | null = null, saved: string | null = null) =>
  createEditorHost({
    report,
    host: {
      fs: new LocalFiles({ home: folder }),
      dialogs: { openPaths: async () => picked, savePath: async () => saved },
      clipboard: { readText, writeText },
    },
  });

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'yuzuos-editor-'));
  await mkdir(join(folder, 'Documents'), { recursive: true });
});
afterEach(async () => {
  await rm(folder, { recursive: true, force: true });
  vi.clearAllMocks();
});

it('opens what the person picked and saves where they say, bytes as they are', async () => {
  const sample = join(folder, 'Documents/hello.rs');
  const report = join(folder, 'Documents/Report.docx');
  await writeFile(sample, 'fn main() {}\n');
  const host = hostOf([sample], report);

  const [opened] = await host.open();
  expect(opened).toMatchObject({ name: 'hello.rs', path: sample });
  expect(new TextDecoder().decode(opened?.bytes)).toBe('fn main() {}\n');

  await host.save('Report.docx', new Uint8Array([0x50, 0x4b, 0xff]), 'application/octet-stream');
  expect([...(await readFile(report))]).toEqual([0x50, 0x4b, 0xff]);
});

it('opens and saves nothing where the person changed their mind', async () => {
  const host = hostOf();
  expect(await host.open()).toEqual([]);
  await host.save('Report.rtf', new Uint8Array([1]), 'application/rtf');
  expect(await host.disk?.exists(join(folder, 'Documents/Report.rtf'))).toBe(false);
});

it('follows links to pages and letters, and starts nothing else', () => {
  const host = hostOf();
  for (const bad of ['javascript:alert(1)', 'file:///etc/passwd', 'steam://run']) {
    host.openLink(bad);
  }
  expect(spawn).not.toHaveBeenCalled();
  expect(report).toHaveBeenCalledTimes(3);
  host.openLink('https://example.com/');
  expect(spawn).toHaveBeenCalledWith('xdg-open', ['https://example.com/'], expect.anything());
});

it('gives an address to the program for mail, and to the desktop where there is none', async () => {
  const appsFor = vi.fn(async () => [
    { id: 'org.example.mail', name: 'Mail', categories: [], opens: [], system: true },
  ]);
  const open = vi.fn(async () => undefined);
  const openers = { associations: { appsFor }, registry: { open } };
  openLink('mailto:ann@example.org', report, openers);
  await vi.waitFor(() =>
    expect(open).toHaveBeenCalledWith('org.example.mail', ['mailto:ann@example.org']),
  );
  expect(appsFor).toHaveBeenCalledWith('x-scheme-handler/mailto');
  openLink('geo:0,0?q=Pier', report, openers);
  await vi.waitFor(() => expect(open).toHaveBeenCalledWith('org.example.mail', ['geo:0,0?q=Pier']));
  expect(appsFor).toHaveBeenCalledWith('x-scheme-handler/geo');
  expect(spawn).not.toHaveBeenCalled();
  appsFor.mockResolvedValueOnce([]);
  openLink('mailto:ann@example.org', report, openers);
  await vi.waitFor(() => expect(spawn).toHaveBeenCalledOnce());
});
