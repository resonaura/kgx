/* SPDX-License-Identifier: Apache-2.0. */
export interface WebNotice {
  addEventListener(type: 'show' | 'error' | 'click' | 'close', listener: () => void): void;
  removeEventListener(type: 'show' | 'error' | 'click' | 'close', listener: () => void): void;
  close(): void;
}

export interface WebNotificationApi {
  new (title: string, options?: { tag?: string; body?: string; data?: unknown }): WebNotice;
  readonly permission: NotificationPermission;
  requestPermission(): Promise<NotificationPermission>;
}

export interface WebWorkerMessage {
  readonly source: unknown;
  readonly data: unknown;
}

export interface WebNotificationWorker {
  readonly registration: {
    readonly active: object | null;
    showNotification(
      title: string,
      options: {
        tag: string;
        body?: string;
        data: unknown;
        actions?: { action: string; title: string }[];
      },
    ): Promise<void>;
    getNotifications(options: {
      tag: string;
    }): Promise<readonly { readonly data: unknown; close(): void }[]>;
  };
  readonly messages: {
    addEventListener(type: 'message', listener: (event: WebWorkerMessage) => void): void;
    removeEventListener(type: 'message', listener: (event: WebWorkerMessage) => void): void;
  };
}

const NOTICE = 'kgx.app.notification.v1';
export const RESPONSE = 'kgx.app.notification-response.v1';

export function noticeData(appId: string, tag: string) {
  return { type: NOTICE, appId, tag };
}

export function noticeIdentity(value: unknown): { appId: string; tag: string } | undefined {
  if (!value || typeof value !== 'object') return undefined;
  if (Reflect.get(value, 'type') !== NOTICE) return undefined;
  const appId: unknown = Reflect.get(value, 'appId');
  const tag: unknown = Reflect.get(value, 'tag');
  return typeof appId === 'string' && typeof tag === 'string' ? { appId, tag } : undefined;
}

export function noticeTag(appId: string, tag: string): string {
  return JSON.stringify([appId, tag]);
}
