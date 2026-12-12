/* SPDX-License-Identifier: Apache-2.0. */
import { bindWebNotificationWorker, type WebNotificationClick } from '@kgx/app/web/worker';
import { noticeData } from '../src/web/notice.js';

declare const self: ServiceWorkerGlobalScope;
const scope = self;
let click: ((event: WebNotificationClick) => void) | undefined;
bindWebNotificationWorker(
  {
    clients: scope.clients,
    addEventListener(type, listener) {
      click = listener;
      scope.addEventListener(type, listener);
    },
    removeEventListener(type, listener) {
      scope.removeEventListener(type, listener);
    },
  },
  'dev.kgx.web-probe',
);
scope.addEventListener('install', (event) => event.waitUntil(scope.skipWaiting()));
scope.addEventListener('activate', (event) => event.waitUntil(scope.clients.claim()));
scope.addEventListener('message', (event) => {
  if (
    !event.data ||
    typeof event.data !== 'object' ||
    Reflect.get(event.data, 'type') !== 'probe-click'
  )
    return;
  // Simulate the click boundary; delivery to a real controlled page uses the actual worker APIs.
  click?.({
    notification: { data: noticeData('dev.kgx.web-probe', 'transport'), close() {} },
    action: 'open',
    waitUntil: (promise) => event.waitUntil(promise),
  });
});
