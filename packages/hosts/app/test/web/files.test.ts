/* SPDX-License-Identifier: Apache-2.0. */
import { afterEach, expect, it, vi } from 'vitest';
import { fileDialogs, resetPlatform } from '../../src/index.js';
import { fixture } from './fake.js';

const cleanup: Array<() => void> = [];
function create() {
  const f = fixture();
  cleanup.push(() => f.host.dispose());
  return f;
}
afterEach(() => {
  for (const close of cleanup.splice(0)) close();
  resetPlatform();
});

it('opens binary snapshots and writes bytes before closing, with normalized picker filters', async () => {
  const f = create();
  const files = fileDialogs(f.host);
  expect(await files.open({ multiple: true })).toEqual([
    { name: 'binary.bin', bytes: new Uint8Array([0, 255, 42]) },
  ]);
  const bytes = new Uint8Array([255, 0, 7]);
  expect(
    await files.save(
      {
        title: 'Save',
        defaultName: 'sample.txt',
        filters: [{ name: 'Text', extensions: ['txt', '.md'] }],
      },
      bytes,
    ),
  ).toEqual({ name: 'saved.bin' });
  expect(f.saved()).toEqual(bytes);
  expect(f.stream.close).toHaveBeenCalledOnce();
  expect(f.pickers.showSaveFilePicker).toHaveBeenCalledWith({
    suggestedName: 'sample.txt',
    types: [{ description: 'Text', accept: { 'application/octet-stream': ['.txt', '.md'] } }],
  });
});

it('maps picker AbortError to no selection but propagates security and read errors', async () => {
  const f = create();
  const files = fileDialogs(f.host);
  f.pickers.showOpenFilePicker.mockRejectedValueOnce(new DOMException('Cancel', 'AbortError'));
  expect(await files.open()).toBeNull();
  f.pickers.showSaveFilePicker.mockRejectedValueOnce(new DOMException('Cancel', 'AbortError'));
  expect(await files.save({ title: 'Save', defaultName: 'a' }, new Uint8Array())).toBeNull();
  f.pickers.showOpenFilePicker.mockRejectedValueOnce(
    new DOMException('Gesture required', 'SecurityError'),
  );
  await expect(files.open()).rejects.toMatchObject({ name: 'SecurityError' });
  f.pickers.showOpenFilePicker.mockResolvedValueOnce([
    {
      getFile: async () => {
        throw new Error('read failed');
      },
    },
  ]);
  await expect(files.open()).rejects.toThrow('read failed');
  expect(f.stream.write).not.toHaveBeenCalled();
});

it('snapshots mutable bytes before a save picker resolves', async () => {
  const f = create();
  const files = fileDialogs(f.host);
  let choose: (value: Awaited<ReturnType<typeof f.pickers.showSaveFilePicker>>) => void = () => {
    throw new Error('not ready');
  };
  f.pickers.showSaveFilePicker.mockReturnValueOnce(
    new Promise((resolve) => {
      choose = resolve;
    }),
  );
  const bytes = new Uint8Array([0, 255, 9]);
  const saving = files.save({ title: 'Save', defaultName: 'snapshot.bin' }, bytes);
  bytes.fill(7);
  choose({ name: 'snapshot.bin', createWritable: async () => f.stream });
  await saving;
  expect(f.saved()).toEqual(new Uint8Array([0, 255, 9]));
});

it('aborts incomplete writes, preserves write errors and reports abort failures', async () => {
  const f = create();
  const files = fileDialogs(f.host);
  const failure = new DOMException('write aborted', 'AbortError');
  f.stream.write.mockRejectedValueOnce(failure);
  await expect(files.save({ title: 'Save', defaultName: 'a' }, new Uint8Array())).rejects.toBe(
    failure,
  );
  expect(f.stream.abort).toHaveBeenCalledWith(failure);
  expect(f.stream.close).not.toHaveBeenCalled();
  f.stream.close.mockRejectedValueOnce(new Error('commit failed'));
  f.stream.abort.mockRejectedValueOnce(new Error('cleanup failed'));
  await expect(
    files.save({ title: 'Save', defaultName: 'a' }, new Uint8Array()),
  ).rejects.toMatchObject({
    name: 'AggregateError',
    errors: [
      expect.objectContaining({ message: 'commit failed' }),
      expect.objectContaining({ message: 'cleanup failed' }),
    ],
  });
});

it('stops a pending write from committing after host disposal', async () => {
  const f = create();
  let release: () => void = () => {
    throw new Error('not ready');
  };
  f.stream.write.mockReturnValueOnce(
    new Promise<void>((resolve) => {
      release = resolve;
    }),
  );
  const saving = fileDialogs(f.host).save({ title: 'Save', defaultName: 'a' }, new Uint8Array());
  const rejected = expect(saving).rejects.toThrow('disposed');
  await vi.waitFor(() => expect(f.stream.write).toHaveBeenCalledOnce());
  f.host.dispose();
  release();
  await rejected;
  expect(f.stream.abort).toHaveBeenCalledOnce();
  expect(f.stream.close).not.toHaveBeenCalled();
});
