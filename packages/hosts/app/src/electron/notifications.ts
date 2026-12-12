/* SPDX-License-Identifier: Apache-2.0. */
import type { NotificationConstructorOptions } from 'electron';
import type { PlatformInfo } from '../platform.js';
import type { NotificationResponse, NotificationService } from '../port/services.js';
import { unavailableNotifications } from '../port/unavailable.js';

interface Notice {
  on(event: 'click', listener: () => void): void;
  on(event: 'action', listener: (details: { actionIndex: number }) => void): void;
  once(event: 'show', listener: () => void): void;
  once(event: 'close', listener: () => void): void;
  once(event: 'failed', listener: (event: unknown, error: string) => void): void;
  removeAllListeners(): void;
  show(): void;
  close(): void;
}
export interface NotificationApi {
  new (options: NotificationConstructorOptions): Notice;
  isSupported(): boolean;
}

export function electronNotifications(
  Api: NotificationApi,
  platform: PlatformInfo,
  appId: string,
): { service: NotificationService; dispose(): void } {
  if (!Api.isSupported())
    return {
      service: unavailableNotifications(
        platform,
        'Electron notifications are unavailable on this OS',
      ),
      dispose() {},
    };
  const listeners = new Set<(value: NotificationResponse) => void>();
  const notices = new Map<string, { close(): void }>();
  let disposed = false;
  const live = () => {
    if (disposed) throw new Error('Electron app host is disposed.');
  };
  const service: NotificationService = {
    support: { supported: true },
    async notify({ tag, title, body, actions }) {
      live();
      notices.get(tag)?.close();
      const notice = new Api({
        id: `${appId}:${tag}`,
        title,
        body,
        actions: actions?.map(({ label }) => ({ type: 'button', text: label })),
      });
      let finish: ((error?: Error) => void) | undefined;
      const result = new Promise<void>((resolve, reject) => {
        finish = (error) => {
          if (error) reject(error);
          else resolve();
          finish = undefined;
        };
      });
      const entry = {
        close() {
          finish?.(new Error('Notification closed before it was shown.'));
          if (notices.get(tag) === entry) notices.delete(tag);
          notice.removeAllListeners();
          notice.close();
        },
      };
      notices.set(tag, entry);
      notice.on('click', () => {
        for (const listener of listeners) listener({ tag });
      });
      notice.on('action', (details) => {
        const actionId = actions?.[details.actionIndex]?.id;
        if (actionId !== undefined) for (const listener of listeners) listener({ tag, actionId });
      });
      notice.once('show', () => finish?.());
      notice.once('failed', (_, error) => {
        finish?.(new Error(`Notification failed: ${error}`));
        entry.close();
      });
      notice.once('close', () => {
        finish?.(new Error('Notification closed before it was shown.'));
        if (notices.get(tag) === entry) notices.delete(tag);
        notice.removeAllListeners();
      });
      try {
        notice.show();
      } catch (error) {
        finish?.(error instanceof Error ? error : new Error('Notification failed.'));
        entry.close();
      }
      return result;
    },
    async dismiss(tag) {
      live();
      notices.get(tag)?.close();
    },
    onResponse(listener) {
      live();
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
  return {
    service,
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const entry of notices.values()) entry.close();
      listeners.clear();
    },
  };
}
