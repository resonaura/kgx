/* SPDX-License-Identifier: Apache-2.0. */
import { noticeIdentity, RESPONSE } from './notice.js';

export interface WebNotificationClick {
  readonly notification: { readonly data: unknown; close(): void };
  readonly action: string;
  waitUntil(promise: Promise<unknown>): void;
}

export interface WebNotificationScope {
  addEventListener(
    type: 'notificationclick',
    listener: (event: WebNotificationClick) => void,
  ): void;
  removeEventListener(
    type: 'notificationclick',
    listener: (event: WebNotificationClick) => void,
  ): void;
  readonly clients: {
    matchAll(options: { type: 'window'; includeUncontrolled: false }): Promise<
      readonly {
        postMessage(message: unknown): void;
      }[]
    >;
  };
}

/** Install in the app's own service worker. Only this app's notifications reach controlled clients. */
export function bindWebNotificationWorker(scope: WebNotificationScope, appId: string): () => void {
  if (!appId.trim()) throw new TypeError('A notification app id is required.');
  const click = (event: WebNotificationClick) => {
    const identity = noticeIdentity(event.notification.data);
    if (identity?.appId !== appId) return;
    event.notification.close();
    event.waitUntil(
      scope.clients.matchAll({ type: 'window', includeUncontrolled: false }).then((clients) => {
        for (const client of clients)
          client.postMessage({
            type: RESPONSE,
            ...identity,
            ...(event.action ? { actionId: event.action } : {}),
          });
      }),
    );
  };
  scope.addEventListener('notificationclick', click);
  return () => scope.removeEventListener('notificationclick', click);
}
