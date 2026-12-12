/* SPDX-License-Identifier: Apache-2.0. */
import { afterEach, expect, it } from 'vitest';
import { resetPlatform } from '../../src/index.js';
import { electronAppChannels } from '../../src/electron/protocol.js';
import { fixture } from './fake.js';

const fixtures: Array<Awaited<ReturnType<typeof fixture>>> = [];
afterEach(() => {
  for (const f of fixtures.splice(0)) f.dispose();
  resetPlatform();
});

it('rejects malformed and unknown operations before invoking privileged services', async () => {
  const f = await fixture();
  fixtures.push(f);
  const malformed: unknown[] = [
    null,
    {},
    [],
    { op: '__proto__', args: [] },
    { op: 'clipboard.writeText', args: [1] },
    { op: 'clipboard.writeText', args: ['x', 'extra'] },
    { op: 'clipboard.writeText', args: ['x'], extra: true },
    { op: 'clipboard.writeText', args: ['x'.repeat(1024 * 1024 + 1)] },
    { op: 'window.activate', args: [true] },
    {
      op: 'notifications.notify',
      args: [{ tag: 'a', title: 'b', actions: [{ id: 3, label: 'Go' }] }],
    },
    { op: 'dialogs.openPaths', args: [{ multiple: 'yes' }] },
    {
      op: 'dialogs.savePath',
      args: [{ title: 'Save', defaultName: 'a', filters: [{ name: 'x', extensions: [1] }] }],
    },
    { op: 'secureStorage.set', args: ['account'] },
    { op: 'secureStorage.set', args: ['account', {}] },
    { op: 'files.open', args: [{ directories: true }] },
    { op: 'files.open', args: [{ path: '/private/secret' }] },
    { op: 'files.save', args: [{ title: 'Save', defaultName: 'a' }, 'not bytes'] },
    {
      op: 'files.save',
      args: [{ title: 'Save', defaultName: 'a' }, new DataView(new ArrayBuffer(1))],
    },
  ];
  for (const request of malformed) {
    expect(
      await f.ipcMain.invoke(f.window.webContents, electronAppChannels().invoke, request),
    ).toEqual({ ok: false, message: 'Invalid app host request.' });
  }
  expect(f.api.clipboard.writeText).not.toHaveBeenCalled();
  expect(f.api.dialog.showOpenDialog).not.toHaveBeenCalled();
  expect(f.api.dialog.showSaveDialog).not.toHaveBeenCalled();
  expect(f.openSecret).not.toHaveBeenCalled();
  expect(f.notices).toHaveLength(0);
});

it('rejects other windows and subframes even with well-formed payloads', async () => {
  const f = await fixture();
  fixtures.push(f);
  await expect(
    f.ipcMain.invoke({}, electronAppChannels().invoke, {
      op: 'clipboard.writeText',
      args: ['stolen'],
    }),
  ).rejects.toThrow('Unauthorized');
  const handler = f.ipcMain.handlers.get(electronAppChannels().invoke);
  expect(() =>
    handler?.(
      { sender: f.window.webContents, senderFrame: {} },
      { op: 'clipboard.writeText', args: ['stolen'] },
    ),
  ).toThrow('Unauthorized');
  expect(f.api.clipboard.writeText).not.toHaveBeenCalled();
});
