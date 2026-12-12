/* SPDX-License-Identifier: Apache-2.0. */
import { afterEach, expect, it } from 'vitest';
import { fileDialogs, resetPlatform, UnsupportedError } from '../../src/index.js';
import { createMobileAppHost } from '../../src/mobile/index.js';
import { fixture } from './fake.js';

const cleanup: Array<() => void> = [];
async function create() {
  const f = await fixture();
  cleanup.push(() => f.host.dispose());
  return f;
}
afterEach(() => {
  for (const stop of cleanup.splice(0)) stop();
  resetPlatform();
});

it('imports binary snapshots and exports complete bytes with the provider filename', async () => {
  const f = await create();
  const files = fileDialogs(f.host);
  const picked = await files.open({ multiple: true });
  expect(picked).toEqual([{ name: 'selected.bin', bytes: new Uint8Array([0, 255, 42]) }]);
  expect(f.picker.getDocumentAsync).toHaveBeenCalledWith({
    multiple: true,
    copyToCacheDirectory: true,
  });
  f.files.get('cache://selected')?.fill(9);
  expect(picked?.[0]?.bytes).toEqual(new Uint8Array([0, 255, 42]));
  f.directory.createFile.mockReturnValueOnce(
    new f.modules.FileSystem.File('export://provider.bin'),
  );
  expect(
    await files.save({ title: 'Save', defaultName: 'requested.bin' }, new Uint8Array([0, 255, 7])),
  ).toEqual({ name: 'provider.bin' });
  expect(f.files.get('export://provider.bin')).toEqual(new Uint8Array([0, 255, 7]));
});

it('maps only explicit picker cancellations to null and preserves picker/read/write errors', async () => {
  const f = await create();
  const files = fileDialogs(f.host);
  f.picker.getDocumentAsync.mockResolvedValueOnce({ canceled: true });
  expect(await files.open()).toBeNull();
  for (const code of ['ERR_PICKER_CANCELLED', 'ERR_FILE_PICKING_CANCELLED']) {
    f.pickDirectoryAsync.mockRejectedValueOnce(Object.assign(new Error('cancelled'), { code }));
    expect(await files.save({ title: 'Save', defaultName: 'a' }, new Uint8Array())).toBeNull();
  }
  f.picker.getDocumentAsync.mockRejectedValueOnce(new Error('permission denied'));
  await expect(files.open()).rejects.toThrow('permission denied');
  f.read.mockRejectedValueOnce(new Error('read failed'));
  await expect(files.open()).rejects.toThrow('read failed');
  f.pickDirectoryAsync.mockRejectedValueOnce(
    Object.assign(new Error('provider failed'), { code: 'ERR_PROVIDER' }),
  );
  await expect(files.save({ title: 'Save', defaultName: 'a' }, new Uint8Array())).rejects.toThrow(
    'provider failed',
  );
  f.write.mockRejectedValueOnce(new Error('write failed'));
  await expect(files.save({ title: 'Save', defaultName: 'a' }, new Uint8Array())).rejects.toThrow(
    'write failed',
  );
});

it('snapshots bytes before selection and rejects overlapping pickers', async () => {
  const f = await create();
  const files = fileDialogs(f.host);
  let choose: (value: typeof f.directory) => void = () => {
    throw new Error('not ready');
  };
  f.pickDirectoryAsync.mockReturnValueOnce(
    new Promise((resolve) => {
      choose = resolve;
    }),
  );
  const bytes = new Uint8Array([0, 255, 42]);
  const saving = files.save({ title: 'Save', defaultName: 'snapshot.bin' }, bytes);
  bytes.fill(1);
  await expect(files.open()).rejects.toThrow('already open');
  choose(f.directory);
  await saving;
  expect(f.files.get('export://snapshot.bin')).toEqual(new Uint8Array([0, 255, 42]));
});

it('keeps exports inside the selected folder and refuses a known existing filename', async () => {
  const f = await create();
  const files = fileDialogs(f.host);
  for (const name of ['', '..', '../secret', 'a/b', 'a\\b', 'a\u0000b'])
    await expect(
      files.save({ title: 'Save', defaultName: name }, new Uint8Array()),
    ).rejects.toThrow('single filename');
  expect(f.pickDirectoryAsync).not.toHaveBeenCalled();
  f.names.add('existing.bin');
  f.files.set('export://existing.bin', new Uint8Array([42]));
  await expect(
    files.save({ title: 'Save', defaultName: 'existing.bin' }, new Uint8Array([9])),
  ).rejects.toThrow('already exists');
  expect(f.files.get('export://existing.bin')).toEqual(new Uint8Array([42]));
  expect(f.directory.createFile).not.toHaveBeenCalled();
});

it('stops a pending selector from writing after disposal and supports independent file capabilities', async () => {
  const f = await create();
  let choose: (value: typeof f.directory) => void = () => {
    throw new Error('not ready');
  };
  f.pickDirectoryAsync.mockReturnValueOnce(
    new Promise((resolve) => {
      choose = resolve;
    }),
  );
  const saving = fileDialogs(f.host).save({ title: 'Save', defaultName: 'a' }, new Uint8Array());
  const rejected = expect(saving).rejects.toThrow('disposed');
  f.host.dispose();
  choose(f.directory);
  await rejected;
  expect(f.write).not.toHaveBeenCalled();
  const host = await createMobileAppHost({
    appId: 'partial',
    modules: { Platform: f.modules.Platform, FileSystem: f.modules.FileSystem },
  });
  cleanup.push(() => host.dispose());
  expect(fileDialogs(host).saveSupport.supported).toBe(true);
  await expect(fileDialogs(host).open()).rejects.toBeInstanceOf(UnsupportedError);
  const empty = await createMobileAppHost({
    appId: 'partial',
    modules: { Platform: f.modules.Platform, DocumentPicker: f.picker },
  });
  cleanup.push(() => empty.dispose());
  expect(fileDialogs(empty).openSupport.supported).toBe(false);
});
