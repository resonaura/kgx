/* SPDX-License-Identifier: Apache-2.0. */
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { fileDialogs, UnsupportedError, resetPlatform } from '../src/index.js';
import { createNativeAppHost } from '../src/native/index.js';
import { nodeFileDialogs } from '../src/native/files.js';
import { createElectronAppHost } from '../src/electron/index.js';
import { describeAppHost } from '../src/electron/main.js';
import { fixture } from './electron/fake.js';

const directories: string[] = [];
const cleanups: Array<() => void> = [];
afterEach(async () => {
  for (const close of cleanups.splice(0)) close();
  for (const dir of directories.splice(0)) await rm(dir, { recursive: true, force: true });
  resetPlatform();
});
async function directory() {
  const dir = await mkdtemp(join(tmpdir(), 'kgx-file-dialogs-'));
  directories.push(dir);
  return dir;
}

it('opens names and binary bytes, saves bytes, and retains the native path API', async () => {
  const dir = await directory();
  const bytes = new Uint8Array([0, 255, 12, 0, 128]);
  await writeFile(join(dir, 'first.bin'), bytes);
  await writeFile(join(dir, 'empty.bin'), new Uint8Array());
  const promptForPaths = vi.fn(async () => [join(dir, 'first.bin'), join(dir, 'empty.bin')]);
  const savePath = vi.fn(async () => join(dir, 'saved.bin'));
  const host = createNativeAppHost({
    renderer: { promptForPaths },
    savePath,
    appId: 'dev.kgx.files',
    platform: { os: 'macos', engine: 'native' },
  });
  const files = fileDialogs(host);
  expect([files.openSupport, files.saveSupport]).toEqual([
    { supported: true },
    { supported: true },
  ]);
  expect(await files.open({ multiple: true, prompt: 'Import' })).toEqual([
    { name: 'first.bin', bytes },
    { name: 'empty.bin', bytes: new Uint8Array() },
  ]);
  expect(promptForPaths).toHaveBeenCalledWith({
    files: true,
    directories: false,
    multiple: true,
    prompt: 'Import',
  });
  expect(await files.save({ title: 'Export', defaultName: 'saved.bin' }, bytes)).toEqual({
    name: 'saved.bin',
  });
  expect(new Uint8Array(await readFile(join(dir, 'saved.bin')))).toEqual(bytes);
  await files.save({ title: 'Empty', defaultName: 'saved.bin' }, new Uint8Array());
  expect((await readFile(join(dir, 'saved.bin'))).byteLength).toBe(0);
  expect(await host.dialogs.openPaths()).toEqual([join(dir, 'first.bin'), join(dir, 'empty.bin')]);
});

it('does not conflate an available open picker with a missing save picker', async () => {
  const dir = await directory();
  await writeFile(join(dir, 'one.txt'), 'one');
  const host = createNativeAppHost({
    appId: 'dev.kgx.files',
    renderer: {
      promptForPaths: async () => [join(dir, 'one.txt')],
    },
    platform: { os: 'windows', engine: 'native' },
  });
  expect(host.dialogs.support.supported).toBe(false);
  const files = fileDialogs(host);
  expect(files.openSupport.supported).toBe(true);
  expect(files.saveSupport.supported).toBe(false);
  expect(await files.open()).toEqual([{ name: 'one.txt', bytes: new TextEncoder().encode('one') }]);
  await expect(
    files.save({ title: 'Save', defaultName: 'a' }, new Uint8Array()),
  ).rejects.toMatchObject({
    name: 'UnsupportedError',
    service: 'dialogs',
    os: 'windows',
    engine: 'native',
  });
});

it('supports save without open and snapshots bytes before the picker resolves', async () => {
  const dir = await directory();
  const selected: { resolve: (path: string | null) => void } = {
    resolve: (_path: string | null) => {
      throw new Error('picker not ready');
    },
  };
  const path = new Promise<string | null>((resolve) => {
    selected.resolve = resolve;
  });
  const files = nodeFileDialogs({ save: () => path }, { os: 'macos', engine: 'native' });
  expect(files.openSupport.supported).toBe(false);
  expect(files.saveSupport.supported).toBe(true);
  await expect(files.open()).rejects.toBeInstanceOf(UnsupportedError);
  const bytes = Buffer.from([0, 255, 42]);
  const saving = files.save({ title: 'Save', defaultName: 'snapshot.bin' }, bytes);
  bytes.fill(9);
  selected.resolve(join(dir, 'snapshot.bin'));
  await saving;
  expect([...(await readFile(join(dir, 'snapshot.bin')))]).toEqual([0, 255, 42]);
});

it('cancels without touching files and propagates picker/read/write failures', async () => {
  const dir = await directory();
  const existing = join(dir, 'keep.bin');
  await writeFile(existing, new Uint8Array([1, 2, 3]));
  const open = vi.fn(async (): Promise<string[] | null> => null);
  const save = vi.fn(async (): Promise<string | null> => null);
  const files = nodeFileDialogs({ open, save }, { os: 'linux', engine: 'native' });
  expect(await files.open()).toBeNull();
  expect(
    await files.save({ title: 'Save', defaultName: 'keep.bin' }, new Uint8Array([9])),
  ).toBeNull();
  expect([...(await readFile(existing))]).toEqual([1, 2, 3]);
  open.mockRejectedValueOnce(new Error('picker failed'));
  await expect(files.open()).rejects.toThrow('picker failed');
  open.mockResolvedValueOnce([join(dir, 'missing')]);
  await expect(files.open()).rejects.toMatchObject({ code: 'ENOENT' });
  save.mockResolvedValueOnce(dir);
  await expect(
    files.save({ title: 'Save', defaultName: 'x' }, new Uint8Array()),
  ).rejects.toMatchObject({ code: 'EISDIR' });
});

it('transfers binary bytes through the Electron preload and reads/writes real temporary files', async () => {
  const dir = await directory();
  const bytes = new Uint8Array(2 * 1024 * 1024);
  bytes.fill(255);
  bytes[12] = 0;
  await writeFile(join(dir, 'binary.bin'), bytes);
  const f = await fixture();
  cleanups.push(() => f.dispose());
  f.api.dialog.showOpenDialog.mockResolvedValue({
    canceled: false,
    filePaths: [join(dir, 'binary.bin')],
  });
  f.api.dialog.showSaveDialog.mockResolvedValue({
    canceled: false,
    filePath: join(dir, 'saved.bin'),
  });
  const files = fileDialogs(f.host);
  const picked = await files.open();
  expect(picked).toHaveLength(1);
  expect(picked?.[0]).toEqual({ name: 'binary.bin', bytes });
  expect(await files.save({ title: 'Save', defaultName: 'saved.bin' }, bytes)).toEqual({
    name: 'saved.bin',
  });
  expect(new Uint8Array(await readFile(join(dir, 'saved.bin')))).toEqual(bytes);
  f.api.dialog.showOpenDialog.mockResolvedValueOnce({ canceled: true, filePaths: [] });
  f.api.dialog.showSaveDialog.mockResolvedValueOnce({ canceled: true, filePath: '' });
  expect(await files.open()).toBeNull();
  expect(await files.save({ title: 'Save', defaultName: 'a' }, bytes)).toBeNull();
  f.api.dialog.showOpenDialog.mockResolvedValueOnce({
    canceled: false,
    filePaths: [join(dir, 'gone')],
  });
  await expect(files.open()).rejects.toThrow('ENOENT');
});

it('keeps old custom hosts and old bridge descriptions compatible', async () => {
  const f = await fixture();
  cleanups.push(() => f.dispose());
  const description = describeAppHost(f.main);
  const oldHost = { ...f.main, dialogs: { ...f.main.dialogs, files: undefined } };
  await expect(fileDialogs(oldHost).open()).rejects.toBeInstanceOf(UnsupportedError);
  const host = await createElectronAppHost({
    ...f.bridge,
    describe: async () => ({ platform: description.platform, support: description.support }),
  });
  cleanups.push(() => host.dispose());
  expect(fileDialogs(host).openSupport.supported).toBe(false);
  await expect(fileDialogs(host).open()).rejects.toBeInstanceOf(UnsupportedError);
  await host.clipboard.writeText('old bridge');
  expect(await host.clipboard.readText()).toBe('old bridge');
});

it('snapshots renderer bytes even when a bridge queues the request', async () => {
  const dir = await directory();
  const f = await fixture();
  cleanups.push(() => f.dispose());
  f.api.dialog.showSaveDialog.mockResolvedValue({
    canceled: false,
    filePath: join(dir, 'queued.bin'),
  });
  const queued: { release: () => void } = {
    release: () => {
      throw new Error('bridge not ready');
    },
  };
  const ready = new Promise<void>((resolve) => {
    queued.release = resolve;
  });
  const host = await createElectronAppHost({
    ...f.bridge,
    async invoke(request) {
      await ready;
      return f.bridge.invoke(request);
    },
  });
  cleanups.push(() => host.dispose());
  const bytes = new Uint8Array([0, 255, 7]);
  const saving = fileDialogs(host).save({ title: 'Save', defaultName: 'queued.bin' }, bytes);
  bytes.fill(9);
  queued.release();
  await saving;
  expect([...(await readFile(join(dir, 'queued.bin')))]).toEqual([0, 255, 7]);
});
