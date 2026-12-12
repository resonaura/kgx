/* SPDX-License-Identifier: Apache-2.0. */
import { expect, it, vi } from 'vitest';
import {
  bindWebNotificationWorker,
  type WebNotificationClick,
  type WebNotificationScope,
} from '../../src/web/worker.js';
import { noticeData, RESPONSE } from '../../src/web/notice.js';

it('routes only owned notification actions to controlled clients and unregisters cleanly', async () => {
  const listeners = new Set<(event: WebNotificationClick) => void>();
  const postMessage = vi.fn();
  const close = vi.fn();
  const matchAll = vi.fn(async () => [{ postMessage }]);
  const scope = {
    clients: { matchAll },
    addEventListener(_type, listener) {
      listeners.add(listener);
    },
    removeEventListener(_type, listener) {
      listeners.delete(listener);
    },
  } satisfies WebNotificationScope;
  const stop = bindWebNotificationWorker(scope, 'dev.kgx.web');
  const waits: Promise<unknown>[] = [];
  const event = (data: unknown): WebNotificationClick => ({
    notification: { data, close },
    action: 'open',
    waitUntil: (promise) => {
      waits.push(promise);
    },
  });
  for (const listener of listeners) {
    listener(event({ appId: 'dev.kgx.web', tag: 'a' }));
    listener(event(noticeData('another', 'a')));
  }
  expect(close).not.toHaveBeenCalled();
  for (const listener of listeners) listener(event(noticeData('dev.kgx.web', 'a')));
  await Promise.all(waits);
  expect(matchAll).toHaveBeenCalledWith({ type: 'window', includeUncontrolled: false });
  expect(postMessage).toHaveBeenCalledWith({
    type: RESPONSE,
    appId: 'dev.kgx.web',
    tag: 'a',
    actionId: 'open',
  });
  expect(close).toHaveBeenCalledOnce();
  stop();
  expect(listeners.size).toBe(0);
});
