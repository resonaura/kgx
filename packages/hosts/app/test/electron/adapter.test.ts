/* SPDX-License-Identifier: Apache-2.0. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UnsupportedError, has, platform, resetPlatform } from '../../src/index.js';
import { appHostConformance } from '../../src/testing/index.js';
import { electronAppChannels } from '../../src/electron/protocol.js';
import { unavailableClipboard } from '../../src/port/unavailable.js';
import { bindElectronAppHost } from '../../src/electron/main.js';
import { fixture } from './fake.js';

const fixtures: Array<Awaited<ReturnType<typeof fixture>>> = [];
async function create(options?: Parameters<typeof fixture>[0]) {
  const f = await fixture(options);
  fixtures.push(f);
  return f;
}
afterEach(() => {
  for (const f of fixtures.splice(0)) f.dispose();
  resetPlatform();
});

for (const options of [{}, { keyring: false, notifications: false }]) {
  describe(`Electron port through a serialized bridge (${JSON.stringify(options)})`, () => {
    for (const check of appHostConformance({ create: async () => (await create(options)).host }))
      it(check.name, () => check.run());
  });
}

it('forwards window, clipboard and dialog operations to main', async () => {
  const f = await create();
  await f.host.window.setTitle('Notes');
  await f.host.window.activate();
  await f.host.window.minimize();
  await f.host.window.zoom();
  await f.host.window.toggleFullscreen();
  expect(f.window.title).toBe('Notes');
  expect(f.window.show).toHaveBeenCalledOnce();
  expect(f.window.focus).toHaveBeenCalledOnce();
  expect(f.window.minimize).toHaveBeenCalledOnce();
  expect(await f.host.window.state()).toMatchObject({ fullscreen: true, maximized: true });
  await f.host.window.zoom();
  expect(f.window.maximized).toBe(false);
  f.clearClipboard();
  expect(await f.host.clipboard.readText()).toBeNull();
  await f.host.clipboard.writeText('');
  expect(await f.host.clipboard.readText()).toBe('');
  expect(
    await f.host.dialogs.openPaths({ directories: true, multiple: true, prompt: 'Choose' }),
  ).toEqual(['/tmp/a.txt']);
  expect(f.api.dialog.showOpenDialog).toHaveBeenCalledWith(f.window, {
    buttonLabel: 'Choose',
    properties: ['openDirectory', 'multiSelections'],
  });
  await f.host.dialogs.savePath({
    title: 'Save',
    defaultName: 'a.txt',
    defaultDirectory: '/tmp',
    filters: [{ name: 'Text', extensions: ['txt'] }],
  });
  expect(f.api.dialog.showSaveDialog).toHaveBeenCalledWith(f.window, {
    title: 'Save',
    defaultPath: '/tmp/a.txt',
    filters: [{ name: 'Text', extensions: ['txt'] }],
  });
  f.api.dialog.showOpenDialog.mockResolvedValueOnce({ canceled: true, filePaths: [] });
  f.api.dialog.showSaveDialog.mockResolvedValueOnce({ canceled: true, filePath: '' });
  expect(await f.host.dialogs.openPaths()).toBeNull();
  expect(await f.host.dialogs.savePath({ title: 'Save', defaultName: 'a' })).toBeNull();
  expect(platform.engine).toBe('electron');
  expect(has('appearance')).toBe(true);
});

it('propagates asynchronous failures without resolving early', async () => {
  const f = await create();
  f.api.clipboard.writeText.mockRejectedValueOnce(new Error('clipboard denied'));
  await expect(f.host.clipboard.writeText('x')).rejects.toThrow('clipboard denied');
  f.api.dialog.showOpenDialog.mockRejectedValueOnce(new Error('dialog failed'));
  await expect(f.host.dialogs.openPaths()).rejects.toThrow('dialog failed');
  await f.host.secureStorage.set('account', 'secret');
  expect(f.openSecret).toHaveBeenCalledWith('dev.kgx.test', 'account');
});

it('rejects failed delivery and closes pending notifications on disposal', async () => {
  const f = await create({ pendingNotification: true });
  const pending = f.host.notifications.notify({ tag: 'one', title: 'Pending' });
  const failed = expect(pending).rejects.toThrow('Notification failed: denied');
  await vi.waitFor(() => expect(f.notices).toHaveLength(1));
  f.notices[0]?.emit('failed', {}, 'denied');
  await failed;
  expect(f.notices[0]?.closed).toBe(true);
  expect(f.notices[0]?.eventNames()).toEqual([]);
  const next = f.host.notifications.notify({ tag: 'two', title: 'Pending' });
  const closed = expect(next).rejects.toThrow('closed before it was shown');
  await vi.waitFor(() => expect(f.notices).toHaveLength(2));
  f.main.dispose();
  await closed;
  expect(f.notices[1]?.closed).toBe(true);
});

it('replaces notifications by tag, maps action ids, and releases subscriptions', async () => {
  const f = await create();
  const first = vi.fn();
  const second = vi.fn();
  const scheme = vi.fn();
  const stop = f.host.notifications.onResponse(first);
  f.host.notifications.onResponse(second);
  const stopScheme = f.host.appearance.onChange(scheme);
  await f.host.notifications.notify({
    tag: 'build',
    title: 'Done',
    actions: [{ id: 'open', label: 'Open' }],
  });
  const notice = f.notices.at(-1);
  expect(notice).toBeDefined();
  expect(notice?.options).toMatchObject({
    id: 'dev.kgx.test:build',
    actions: [{ type: 'button', text: 'Open' }],
  });
  notice?.emit('action', { actionIndex: 0 }, 0);
  expect(first).toHaveBeenCalledWith({ tag: 'build', actionId: 'open' });
  stop();
  notice?.emit('click', {});
  expect(first).toHaveBeenCalledTimes(1);
  expect(second).toHaveBeenCalledTimes(2);
  f.api.nativeTheme.shouldUseDarkColors = false;
  f.api.nativeTheme.emit('updated');
  expect(scheme).toHaveBeenCalledWith('light');
  stopScheme();
  f.api.nativeTheme.emit('updated');
  expect(scheme).toHaveBeenCalledTimes(1);
  await f.host.notifications.notify({ tag: 'build', title: 'Again' });
  expect(notice?.closed).toBe(true);
  f.host.dispose();
  expect(f.ipc.listenerCount(electronAppChannels().event)).toBe(0);
  await expect(f.host.window.state()).rejects.toThrow('disposed');
  expect(() => f.host.appearance.onChange(scheme)).toThrow('disposed');
  f.main.dispose();
  expect(f.notices.at(-1)?.closed).toBe(true);
  expect(f.api.nativeTheme.listenerCount('updated')).toBe(0);
});

it('preserves UnsupportedError across serialization when capabilities disappear', async () => {
  const f = await create();
  f.unbind();
  const stop = bindElectronAppHost(f.router, {
    ...f.main,
    clipboard: unavailableClipboard(f.main.platform, 'Clipboard permission was revoked'),
  });
  try {
    await expect(f.host.clipboard.writeText('x')).rejects.toBeInstanceOf(UnsupportedError);
    await expect(f.host.clipboard.readText()).rejects.toMatchObject({
      service: 'clipboard',
      os: 'macos',
      engine: 'electron',
      reason: 'Clipboard permission was revoked',
    });
  } finally {
    stop();
  }
});

it('unbinds only its own channels and prevents further calls after the window closes', async () => {
  const f = await create();
  f.router.handle('another:service', () => 42);
  f.window.emit('closed');
  await expect(f.host.window.state()).rejects.toThrow('closed');
  f.unbind();
  f.unbind();
  expect([...f.ipcMain.handlers.keys()]).toEqual(['another:service']);
});
