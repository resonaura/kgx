/* SPDX-License-Identifier: Apache-2.0. */
import { afterEach, expect, it, vi } from 'vitest';
import { has, resetPlatform, UnsupportedError } from '../../src/index.js';
import { createWebAppHost } from '../../src/web/index.js';
import { RESPONSE, noticeData, noticeTag } from '../../src/web/notice.js';
import { fixture } from './fake.js';

const cleanup: Array<() => void> = [];
function create(options?: Parameters<typeof fixture>[0]) {
  const f = fixture(options);
  cleanup.push(() => f.host.dispose());
  return f;
}
afterEach(() => {
  for (const close of cleanup.splice(0)) close();
  resetPlatform();
});

it('requests permission only at notification time and propagates denials', async () => {
  const f = create();
  f.api.permission = 'default';
  expect(f.api.requestPermission).not.toHaveBeenCalled();
  f.api.requestPermission.mockResolvedValueOnce('denied');
  await expect(f.host.notifications.notify({ tag: 'a', title: 'A' })).rejects.toMatchObject({
    name: 'NotAllowedError',
  });
  expect(f.notices).toHaveLength(0);
  expect(has('notifications')).toBe(true);
  f.api.permission = 'denied';
  await expect(f.host.notifications.notify({ tag: 'a', title: 'A' })).rejects.toMatchObject({
    name: 'NotAllowedError',
  });
  expect(f.api.requestPermission).toHaveBeenCalledOnce();
});

it('replaces tags, fans responses out, and clears listeners and notices on disposal', async () => {
  const f = create();
  const first = vi.fn();
  const second = vi.fn();
  const stop = f.host.notifications.onResponse(first);
  f.host.notifications.onResponse(second);
  await f.host.notifications.notify({
    tag: 'build',
    title: 'A',
    actions: [{ id: 'open', label: 'Open' }],
  });
  const previous = f.notices[0];
  expect(previous?.options?.tag).toBe(noticeTag('dev.kgx.web', 'build'));
  expect(previous?.options).not.toHaveProperty('actions');
  previous?.dispatchEvent(new Event('click'));
  stop();
  previous?.dispatchEvent(new Event('click'));
  expect(first).toHaveBeenCalledOnce();
  expect(second).toHaveBeenCalledTimes(2);
  await f.host.notifications.notify({ tag: 'build', title: 'B' });
  expect(previous?.closed).toBe(true);
  f.host.dispose();
  expect(f.notices.every((notice) => notice.closed)).toBe(true);
  f.notices.at(-1)?.dispatchEvent(new Event('click'));
  expect(second).toHaveBeenCalledTimes(2);
});

it('rejects delivery errors and cancels pending window notifications on disposal', async () => {
  const f = create({ manualShow: true });
  const posting = f.host.notifications.notify({ tag: 'a', title: 'A' });
  const failed = expect(posting).rejects.toThrow('delivery failed');
  await vi.waitFor(() => expect(f.notices).toHaveLength(1));
  f.notices[0]?.dispatchEvent(new Event('error'));
  await failed;
  expect(f.notices[0]?.closed).toBe(true);
  const pending = f.host.notifications.notify({ tag: 'b', title: 'B' });
  const aborted = expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  await vi.waitFor(() => expect(f.notices).toHaveLength(2));
  f.host.dispose();
  await aborted;
});

it('does not resurrect a notification dismissed while permission is pending', async () => {
  const f = create();
  f.api.permission = 'default';
  let permission: (value: NotificationPermission) => void = () => {
    throw new Error('not ready');
  };
  f.api.requestPermission.mockReturnValueOnce(
    new Promise((resolve) => {
      permission = resolve;
    }),
  );
  const pending = f.host.notifications.notify({ tag: 'a', title: 'A' });
  const rejected = expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  await f.host.notifications.dismiss('a');
  permission('granted');
  await rejected;
  expect(f.notices).toHaveLength(0);
});

it('reports a nonconstructible notification API as unsupported, without losing permission failures', async () => {
  const f = create();
  class WorkerOnly extends f.api {
    constructor(title: string) {
      super(title);
      throw new TypeError('worker required');
    }
  }
  const host = createWebAppHost({
    appId: 'dev.kgx.web',
    environment: { ...f.environment, Notification: WorkerOnly },
  });
  cleanup.push(() => host.dispose());
  await expect(host.notifications.notify({ tag: 'a', title: 'A' })).rejects.toBeInstanceOf(
    UnsupportedError,
  );
  expect(host.notifications.support).toMatchObject({
    supported: false,
    reason: expect.stringContaining('service worker'),
  });
  expect(has('notifications')).toBe(false);
});

it('uses the service worker for actions and accepts responses only from the active worker and app', async () => {
  const f = create({ worker: true });
  const received = vi.fn();
  f.host.notifications.onResponse(received);
  await f.host.notifications.notify({
    tag: 'a',
    title: 'A',
    actions: [{ id: 'open', label: 'Open' }],
  });
  expect(f.notices).toHaveLength(0);
  expect(f.worker.registration.showNotification).toHaveBeenCalledWith(
    'A',
    expect.objectContaining({
      actions: [{ action: 'open', title: 'Open' }],
      data: noticeData('dev.kgx.web', 'a'),
    }),
  );
  const response = { type: RESPONSE, appId: 'dev.kgx.web', tag: 'a', actionId: 'open' };
  f.message(response, {});
  f.message({ ...response, appId: 'another' });
  f.message({ ...response, actionId: 42 });
  expect(received).not.toHaveBeenCalled();
  f.message(response);
  expect(received).toHaveBeenCalledWith({ tag: 'a', actionId: 'open' });
  f.host.dispose();
  expect(f.messageListeners.size).toBe(0);
  expect(f.persistent[0]?.closed, 'persistent notifications survive page teardown').toBe(false);
});

it('dismisses a worker notification even if showing it has not resolved yet', async () => {
  const f = create({ worker: true });
  let finish: () => void = () => {
    throw new Error('not ready');
  };
  const show = f.worker.registration.showNotification.getMockImplementation();
  f.worker.registration.showNotification.mockImplementationOnce(async (title, data) => {
    await new Promise<void>((resolve) => {
      finish = resolve;
    });
    await show?.(title, data);
  });
  const posting = f.host.notifications.notify({ tag: 'a', title: 'A' });
  await vi.waitFor(() => expect(f.worker.registration.showNotification).toHaveBeenCalledOnce());
  const dismissing = f.host.notifications.dismiss('a');
  finish();
  await posting;
  await dismissing;
  expect(f.persistent[0]?.closed).toBe(true);
});

it('snapshots notification data and the app identity before a permission await', async () => {
  const f = create({ worker: true });
  f.api.permission = 'default';
  let finish: (permission: NotificationPermission) => void = () => {
    throw new Error('not ready');
  };
  f.api.requestPermission.mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  const options = { appId: 'original', environment: f.environment, serviceWorker: f.worker };
  const host = createWebAppHost(options);
  cleanup.push(() => host.dispose());
  const action = { id: 'open', label: 'Open' };
  const notice = { tag: 'original', title: 'Original', actions: [action] };
  const posting = host.notifications.notify(notice);
  notice.tag = 'mutated';
  notice.title = 'Mutated';
  action.label = 'Mutated';
  options.appId = 'mutated';
  finish('granted');
  await posting;
  expect(f.worker.registration.showNotification).toHaveBeenCalledWith(
    'Original',
    expect.objectContaining({
      data: noticeData('original', 'original'),
      actions: [{ action: 'open', title: 'Open' }],
    }),
  );
});

it('reports incomplete worker APIs as unsupported and disposes without touching missing methods', async () => {
  const f = create();
  const host = createWebAppHost({
    appId: 'dev.kgx.web',
    environment: f.environment,
    serviceWorker: { registration: {}, messages: {} } as never,
  });
  cleanup.push(() => host.dispose());
  expect(host.notifications.support).toMatchObject({ supported: false });
  await expect(host.notifications.notify({ tag: 'a', title: 'A' })).rejects.toBeInstanceOf(
    UnsupportedError,
  );
  expect(() => host.dispose()).not.toThrow();
});
