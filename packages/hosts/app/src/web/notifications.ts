/* SPDX-License-Identifier: Apache-2.0. */
import type { PlatformInfo } from '../platform.js';
import {
  UnsupportedError,
  type AppNotification,
  type NotificationResponse,
  type NotificationService,
  type Support,
} from '../port/services.js';
import { unavailableNotifications } from '../port/unavailable.js';
import type { WebAppOptions, WebEnvironment } from './browser.js';
import {
  noticeData,
  noticeIdentity,
  noticeTag,
  RESPONSE,
  type WebWorkerMessage,
} from './notice.js';

function validate(notice: AppNotification): void {
  if (
    typeof notice.tag !== 'string' ||
    typeof notice.title !== 'string' ||
    (notice.body !== undefined && typeof notice.body !== 'string') ||
    (notice.actions !== undefined &&
      (!Array.isArray(notice.actions) ||
        notice.actions.some(
          (action) => typeof action.id !== 'string' || typeof action.label !== 'string',
        )))
  )
    throw new TypeError('Invalid notification.');
}

const aborted = () => new DOMException('Notification was superseded or dismissed.', 'AbortError');

export function webNotifications(
  env: WebEnvironment,
  options: WebAppOptions,
  platform: PlatformInfo,
  live: () => void,
  unavailable: () => void,
): { service: NotificationService; dispose(): void } {
  const api = env.Notification;
  const worker = options.serviceWorker;
  const listeners = new Set<(response: NotificationResponse) => void>();
  const notices = new Map<string, { close(): void }>();
  const pending = new Map<string, { posting?: Promise<void> }>();
  let listening = false;
  const dispose = () => {
    if (listening && worker) worker.messages.removeEventListener('message', message);
    listening = false;
    pending.clear();
    for (const notice of notices.values()) notice.close();
    listeners.clear();
  };
  if (
    !env.secureContext ||
    typeof api !== 'function' ||
    typeof api.requestPermission !== 'function'
  )
    return {
      service: unavailableNotifications(
        platform,
        env.secureContext
          ? 'Notification API is unavailable'
          : 'notifications require a secure browser context',
      ),
      dispose,
    };
  if (
    worker &&
    (typeof worker.registration?.showNotification !== 'function' ||
      typeof worker.registration?.getNotifications !== 'function' ||
      typeof worker.messages?.addEventListener !== 'function' ||
      typeof worker.messages?.removeEventListener !== 'function')
  )
    return {
      service: unavailableNotifications(
        platform,
        'service worker notification APIs are incomplete',
      ),
      dispose,
    };
  let unsupported: string | undefined;
  let permissionRequest: Promise<NotificationPermission> | undefined;
  const enabled = () => {
    live();
    if (unsupported)
      throw new UnsupportedError('notifications', platform.os, platform.engine, unsupported);
  };
  async function permission() {
    let value = api?.permission;
    if (value === 'default' && api) {
      const request = permissionRequest ?? api.requestPermission();
      permissionRequest = request;
      try {
        value = await request;
      } finally {
        if (permissionRequest === request) permissionRequest = undefined;
      }
    }
    if (value !== 'granted')
      throw new DOMException('Notification permission is not granted.', 'NotAllowedError');
  }
  function message(event: WebWorkerMessage) {
    if (!worker?.registration.active || event.source !== worker.registration.active) return;
    const value = event.data;
    if (
      !value ||
      typeof value !== 'object' ||
      Reflect.get(value, 'type') !== RESPONSE ||
      Reflect.get(value, 'appId') !== options.appId
    )
      return;
    const tag: unknown = Reflect.get(value, 'tag');
    const actionId: unknown = Reflect.get(value, 'actionId');
    if (typeof tag !== 'string' || (actionId !== undefined && typeof actionId !== 'string')) return;
    for (const listener of listeners)
      listener({ tag, ...(actionId === undefined ? {} : { actionId }) });
  }
  worker?.messages.addEventListener('message', message);
  listening = worker !== undefined;
  async function close(tag: string) {
    if (worker) {
      for (const notice of await worker.registration.getNotifications({
        tag: noticeTag(options.appId, tag),
      })) {
        const identity = noticeIdentity(notice.data);
        if (identity?.appId === options.appId && identity.tag === tag) notice.close();
      }
    } else notices.get(tag)?.close();
  }
  return {
    dispose,
    service: {
      get support(): Support {
        return unsupported ? { supported: false, reason: unsupported } : { supported: true };
      },
      async notify(input) {
        enabled();
        validate(input);
        const notice: AppNotification = {
          tag: input.tag,
          title: input.title,
          body: input.body,
          actions: input.actions?.map((action) => ({ ...action })),
        };
        const token: { posting?: Promise<void> } = {};
        pending.set(notice.tag, token);
        try {
          await permission();
          enabled();
          if (pending.get(notice.tag) !== token) throw aborted();
          const data = noticeData(options.appId, notice.tag);
          const tag = noticeTag(options.appId, notice.tag);
          if (worker) {
            token.posting = worker.registration.showNotification(notice.title, {
              tag,
              data,
              body: notice.body,
              actions: notice.actions?.map((action) => ({
                action: action.id,
                title: action.label,
              })),
            });
            await token.posting;
            return;
          }
          notices.get(notice.tag)?.close();
          let browserNotice;
          try {
            browserNotice = new api(notice.title, { tag, data, body: notice.body });
          } catch (error) {
            if (!(error instanceof TypeError)) throw error;
            unsupported =
              'this browser cannot construct window notifications; configure the app service worker';
            unavailable();
            const failure = new UnsupportedError(
              'notifications',
              platform.os,
              platform.engine,
              unsupported,
            );
            failure.cause = error;
            throw failure;
          }
          const current = browserNotice;
          let finish: ((error?: Error) => void) | undefined;
          const shown = new Promise<void>((resolve, reject) => {
            finish = (error) => {
              if (error) reject(error);
              else resolve();
              finish = undefined;
            };
          });
          let closed = false;
          const entry = {
            close() {
              if (closed) return;
              closed = true;
              finish?.(aborted());
              for (const [type, fn] of handlers) current.removeEventListener(type, fn);
              if (notices.get(notice.tag) === entry) notices.delete(notice.tag);
              current.close();
            },
          };
          const handlers: Array<['show' | 'error' | 'close' | 'click', () => void]> = [
            ['show', () => finish?.()],
            [
              'error',
              () => {
                finish?.(new Error('Browser notification delivery failed.'));
                entry.close();
              },
            ],
            ['close', () => entry.close()],
            [
              'click',
              () => {
                for (const listener of listeners) listener({ tag: notice.tag });
              },
            ],
          ];
          notices.set(notice.tag, entry);
          for (const [type, fn] of handlers) current.addEventListener(type, fn);
          await shown;
        } finally {
          if (pending.get(notice.tag) === token) pending.delete(notice.tag);
        }
      },
      async dismiss(tag) {
        enabled();
        const token = pending.get(tag);
        pending.delete(tag);
        if (token?.posting) {
          try {
            await token.posting;
          } finally {
            await close(tag);
          }
        } else await close(tag);
      },
      onResponse(listener) {
        enabled();
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
    },
  };
}
