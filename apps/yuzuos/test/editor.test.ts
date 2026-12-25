/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { commandOf } from '../src/apps/entry.js';
import { readApps } from '../src/apps/folders.js';
import { createEditorHost } from '../src/programs/editor.js';
import { EDITOR } from '../src/programs/names.js';

const { spawn } = vi.hoisted(() => ({ spawn: vi.fn(() => ({ once: vi.fn(), unref: vi.fn() })) }));
vi.mock('node:child_process', () => ({ spawn }));

const report = vi.fn();
let folder: string;

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'yuzuos-editor-'));
  await mkdir(join(folder, 'Documents'), { recursive: true });
});

afterEach(async () => {
  await rm(folder, { recursive: true, force: true });
  vi.clearAllMocks();
});

describe('native Linux Editor host', () => {
  it('opens and saves binary and text documents without overwriting existing files', async () => {
    const sample = join(folder, 'Documents/hello.rs');
    await writeFile(sample, 'fn main() {}\n');
    const host = createEditorHost({
      home: folder,
      folder: join(folder, 'Documents'),
      report,
      window: () => ({
        promptForPaths: () => Promise.resolve([sample]),
        writeToClipboard: vi.fn(),
        readFromClipboard: () => null,
      }),
    });

    const opened = await host.open();
    expect(opened).toHaveLength(1);
    expect(opened[0]?.name).toBe('hello.rs');
    expect(new TextDecoder().decode(opened[0]?.bytes)).toBe('fn main() {}\n');

    await host.save(
      'Report.docx',
      new Uint8Array([0x50, 0x4b, 0x03, 0x04]),
      'application/octet-stream',
    );
    await host.save(
      'Report.docx',
      new Uint8Array([0x50, 0x4b, 0x05, 0x06]),
      'application/octet-stream',
    );
    const names = (await readdir(join(folder, 'Documents'))).toSorted();
    expect(names).toEqual(['Report 2.docx', 'Report.docx', 'hello.rs']);
    expect((await readFile(join(folder, 'Documents/Report.docx')))[2]).toBe(0x03);

    const listed = await host.disk?.list(join(folder, 'Documents'));
    expect(listed?.map((item) => item.name)).toEqual(['Report 2.docx', 'Report.docx', 'hello.rs']);
  });

  it('allows http/https/mailto links and blocks unsafe schemes', () => {
    const host = createEditorHost({
      home: folder,
      folder: join(folder, 'Documents'),
      report,
      window: () => null,
    });
    for (const bad of ['javascript:alert(1)', 'file:///etc/passwd', 'steam://run']) {
      host.openLink(bad);
    }
    expect(spawn).not.toHaveBeenCalled();
    expect(report).toHaveBeenCalledTimes(3);

    host.openLink('https://kazumigx.dev/');
    expect(spawn).toHaveBeenCalledWith('xdg-open', ['https://kazumigx.dev/'], expect.anything());
  });

  it('ships a valid FreeDesktop entry with command and file arguments support', async () => {
    const share = fileURLToPath(new URL('../share', import.meta.url));
    const entries = await readApps({ HOME: folder, XDG_DATA_DIRS: '/nowhere' }, [share]);
    const entry = entries.find((item) => item.id === EDITOR);
    expect(entry).toBeDefined();
    expect(commandOf(entry!)).toEqual(['yuzuos-program', 'editor']);
    expect(commandOf(entry!, ['/tmp/demo.docx'])).toEqual([
      'yuzuos-program',
      'editor',
      '/tmp/demo.docx',
    ]);
  });
});
