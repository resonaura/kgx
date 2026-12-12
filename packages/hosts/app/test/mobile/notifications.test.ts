/* SPDX-License-Identifier: Apache-2.0. */
import { afterEach, expect, it, vi } from 'vitest';
import { resetPlatform } from '../../src/index.js';
import { createMobileAppHost } from '../../src/mobile/index.js';
import { notificationId } from '../../src/mobile/identity.js';
import { fixture } from './fake.js';

const cleanup: Array<() => void> = [];
async function create(os?: 'ios' | 'android') {
  const f = await fixture(os);
  cleanup.push(() => f.host.dispose());
  return f;
}
afterEach(() => {
  for (const stop of cleanup.splice(0)) stop();
  resetPlatform();
});

it('creates the Android channel before asking permission, coalesces prompts, and preserves notification input', async () => {
  const f = await create('android');
  expect(f.notifications.setNotificationChannelAsync).not.toHaveBeenCalled();
  expect(f.notifications.getPermissionsAsync).not.toHaveBeenCalled();
  f.permission.granted = false;
  let grant: (value: typeof f.permission) => void = () => {
    throw new Error('not ready');
  };
  f.notifications.requestPermissionsAsync.mockReturnValueOnce(
    new Promise((resolve) => {
      grant = resolve;
    }),
  );
  const action = { id: 'open', label: 'Open' };
  const input = { tag: 'a', title: 'Original', actions: [action] };
  const first = f.host.notifications.notify(input);
  const second = f.host.notifications.notify({ tag: 'b', title: 'B' });
  input.title = 'Changed';
  input.tag = 'changed';
  action.label = 'Changed';
  await vi.waitFor(() => expect(f.notifications.requestPermissionsAsync).toHaveBeenCalledOnce());
  expect(f.notifications.setNotificationChannelAsync).toHaveBeenCalledOnce();
  expect(f.notifications.setNotificationChannelAsync.mock.invocationCallOrder[0]).toBeLessThan(
    f.notifications.requestPermissionsAsync.mock.invocationCallOrder[0] ?? 0,
  );
  grant({ granted: true, canAskAgain: true });
  await Promise.all([first, second]);
  expect(f.scheduled.get(notificationId('dev.kgx.mobile', 'a'))?.content.title).toBe('Original');
  expect(f.notifications.setNotificationCategoryAsync).toHaveBeenCalledWith(
    notificationId('dev.kgx.mobile', 'a'),
    [{ identifier: 'open', buttonTitle: 'Open' }],
  );
  expect(
    [...f.scheduled.values()].every(
      (notice) => notice.trigger?.channelId === notificationId('dev.kgx.mobile', 'channel'),
    ),
  ).toBe(true);
});

it('propagates denial, accepts provisional iOS permission and retains scheduling errors', async () => {
  const f = await create();
  f.permission.granted = false;
  f.permission.canAskAgain = false;
  await expect(f.host.notifications.notify({ tag: 'a', title: 'A' })).rejects.toMatchObject({
    name: 'NotAllowedError',
  });
  expect(f.notifications.requestPermissionsAsync).not.toHaveBeenCalled();
  expect(f.notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
  f.permission.ios = { status: 3 };
  await f.host.notifications.notify({ tag: 'a', title: 'A' });
  expect(f.notifications.requestPermissionsAsync).not.toHaveBeenCalled();
  f.notifications.scheduleNotificationAsync.mockRejectedValueOnce(new Error('schedule failed'));
  await expect(f.host.notifications.notify({ tag: 'b', title: 'B' })).rejects.toThrow(
    'schedule failed',
  );
});

it('scopes responses to app and identifier, fans actions out and removes listeners', async () => {
  const f = await create();
  const first = vi.fn();
  const second = vi.fn();
  const stop = f.host.notifications.onResponse(first);
  f.host.notifications.onResponse(second);
  expect(f.responseListeners.size).toBe(1);
  const id = notificationId('dev.kgx.mobile', 'a');
  f.respond(id, 'open', { kgxApp: 'another', kgxTag: 'a' });
  f.respond('another');
  f.respond(id, 'open', null);
  expect(first).not.toHaveBeenCalled();
  f.respond(id);
  stop();
  f.respond(id, 'open');
  expect(first).toHaveBeenCalledWith({ tag: 'a' });
  expect(first).toHaveBeenCalledOnce();
  expect(second).toHaveBeenLastCalledWith({ tag: 'a', actionId: 'open' });
  await f.host.notifications.notify({ tag: 'a', title: 'Persistent' });
  f.host.dispose();
  expect(f.responseListeners.size).toBe(0);
  expect(f.scheduled.has(id)).toBe(true);
});

it('does not post after dismissal or disposal during permission', async () => {
  const f = await create();
  f.permission.granted = false;
  let grant: (value: typeof f.permission) => void = () => {
    throw new Error('not ready');
  };
  f.notifications.requestPermissionsAsync.mockReturnValueOnce(
    new Promise((resolve) => {
      grant = resolve;
    }),
  );
  const posting = f.host.notifications.notify({ tag: 'a', title: 'A' });
  const rejected = expect(posting).rejects.toThrow('dismissed');
  await vi.waitFor(() => expect(f.notifications.requestPermissionsAsync).toHaveBeenCalledOnce());
  await f.host.notifications.dismiss('a');
  grant({ granted: true, canAskAgain: true });
  await rejected;
  expect(f.notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
  f.notifications.requestPermissionsAsync.mockReturnValueOnce(
    new Promise((resolve) => {
      grant = resolve;
    }),
  );
  const next = f.host.notifications.notify({ tag: 'b', title: 'B' });
  const disposed = expect(next).rejects.toThrow('disposed');
  await vi.waitFor(() => expect(f.notifications.requestPermissionsAsync).toHaveBeenCalledTimes(2));
  f.host.dispose();
  grant({ granted: true, canAskAgain: true });
  await disposed;
  expect(f.notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
});

it('waits for an in-flight schedule before dismissal and retries a failed channel setup', async () => {
  const f = await create('android');
  f.notifications.setNotificationChannelAsync.mockRejectedValueOnce(new Error('channel failed'));
  await expect(f.host.notifications.notify({ tag: 'a', title: 'A' })).rejects.toThrow(
    'channel failed',
  );
  let scheduled: (id: string) => void = () => {
    throw new Error('not ready');
  };
  f.notifications.scheduleNotificationAsync.mockReturnValueOnce(
    new Promise((resolve) => {
      scheduled = resolve;
    }),
  );
  const posting = f.host.notifications.notify({ tag: 'a', title: 'A' });
  await vi.waitFor(() => expect(f.notifications.scheduleNotificationAsync).toHaveBeenCalledOnce());
  const dismissing = f.host.notifications.dismiss('a');
  const previousCalls = f.notifications.dismissNotificationAsync.mock.calls.length;
  scheduled(notificationId('dev.kgx.mobile', 'a'));
  await posting;
  await dismissing;
  expect(f.notifications.dismissNotificationAsync.mock.calls.length).toBe(previousCalls + 1);
  expect(f.notifications.setNotificationChannelAsync).toHaveBeenCalledTimes(2);
});

it('serializes replacement behind an older schedule so the latest tag wins', async () => {
  const f = await create();
  let finish: () => void = () => {
    throw new Error('not ready');
  };
  const schedule = f.notifications.scheduleNotificationAsync.getMockImplementation();
  f.notifications.scheduleNotificationAsync.mockImplementationOnce(async (request) => {
    await new Promise<void>((resolve) => {
      finish = resolve;
    });
    if (!schedule) throw new Error('missing backend');
    return schedule(request);
  });
  const first = f.host.notifications.notify({ tag: 'a', title: 'First' });
  await vi.waitFor(() => expect(f.notifications.scheduleNotificationAsync).toHaveBeenCalledOnce());
  const second = f.host.notifications.notify({ tag: 'a', title: 'Second' });
  await Promise.resolve();
  expect(f.notifications.scheduleNotificationAsync).toHaveBeenCalledOnce();
  finish();
  await Promise.all([first, second]);
  expect(f.scheduled.get(notificationId('dev.kgx.mobile', 'a'))?.content.title).toBe('Second');
});

it('attempts both cancellation and dismissal and preserves their errors', async () => {
  const f = await create();
  f.notifications.cancelScheduledNotificationAsync.mockRejectedValueOnce(
    new Error('cancel failed'),
  );
  f.notifications.dismissNotificationAsync.mockRejectedValueOnce(new Error('dismiss failed'));
  await expect(f.host.notifications.dismiss('a')).rejects.toMatchObject({
    name: 'AggregateError',
    errors: [
      expect.objectContaining({ message: 'cancel failed' }),
      expect.objectContaining({ message: 'dismiss failed' }),
    ],
  });
  await f.host.notifications.notify({ tag: 'a', title: 'Still works' });
  expect(f.scheduled.size).toBe(1);
});

it('rejects invalid notices before permission and drops unavailable action controls', async () => {
  const f = await create();
  await expect(
    f.host.notifications.notify({ tag: 42, title: 'Invalid' } as never),
  ).rejects.toBeInstanceOf(TypeError);
  expect(f.notifications.getPermissionsAsync).not.toHaveBeenCalled();
  const notifications = {
    ...f.notifications,
    setNotificationCategoryAsync: undefined,
    setNotificationChannelAsync: undefined,
  };
  const host = await createMobileAppHost({
    appId: 'dev.kgx.mobile',
    modules: { ...f.modules, Notifications: notifications },
  });
  cleanup.push(() => host.dispose());
  await host.notifications.notify({
    tag: 'a',
    title: 'A',
    actions: [{ id: 'open', label: 'Open' }],
  });
  expect(
    f.scheduled.get(notificationId('dev.kgx.mobile', 'a'))?.content.categoryIdentifier,
  ).toBeUndefined();
  const android = await createMobileAppHost({
    appId: 'android',
    modules: {
      ...f.modules,
      Platform: { OS: 'android', Version: 40 },
      Notifications: notifications,
    },
  });
  cleanup.push(() => android.dispose());
  expect(android.notifications.support.supported).toBe(false);
  const older = await createMobileAppHost({
    appId: 'older',
    modules: {
      ...f.modules,
      Platform: { OS: 'android', Version: 25 },
      Notifications: notifications,
    },
  });
  cleanup.push(() => older.dispose());
  await older.notifications.notify({ tag: 'old', title: 'No channels before Android 8' });
  expect(f.scheduled.get(notificationId('older', 'old'))?.trigger).toBeNull();
});
