/* SPDX-License-Identifier: Apache-2.0. */
import { vi } from 'vitest';
import { createWebAppHost, type WebEnvironment, type WebWritable } from '../../src/web/index.js';
import type { WebNotificationWorker, WebWorkerMessage } from '../../src/web/notice.js';

export function fixture(
  options: { secure?: boolean; worker?: boolean; manualShow?: boolean } = {},
) {
  const notices: FakeNotice[] = [];
  const manualShow = options.manualShow;
  class FakeNotice extends EventTarget {
    static permission: NotificationPermission = 'granted';
    static requestPermission = vi.fn(
      async (): Promise<NotificationPermission> => FakeNotice.permission,
    );
    closed = false;
    constructor(
      readonly title: string,
      readonly options?: { tag?: string; body?: string; data?: unknown },
    ) {
      super();
      notices.push(this);
      if (!manualShow) queueMicrotask(() => this.dispatchEvent(new Event('show')));
    }
    close() {
      if (this.closed) return;
      this.closed = true;
      this.dispatchEvent(new Event('close'));
    }
  }
  const mediaListeners = new Set<(event: { matches: boolean }) => void>();
  const media = {
    matches: true,
    addEventListener: vi.fn((_type: 'change', listener: (event: { matches: boolean }) => void) => {
      mediaListeners.add(listener);
    }),
    removeEventListener: vi.fn(
      (_type: 'change', listener: (event: { matches: boolean }) => void) => {
        mediaListeners.delete(listener);
      },
    ),
  };
  let clipboard: string | null = null;
  const clipboardApi = {
    read: vi.fn(async () =>
      clipboard === null
        ? []
        : [
            {
              types: ['text/plain'],
              getType: async () => new Blob([clipboard ?? ''], { type: 'text/plain' }),
            },
          ],
    ),
    writeText: vi.fn(async (text: string) => {
      clipboard = text;
    }),
  };
  let saved = new Uint8Array();
  const stream = {
    write: vi.fn(async (bytes: Uint8Array<ArrayBuffer>) => {
      saved = new Uint8Array(bytes);
    }),
    close: vi.fn(async () => undefined),
    abort: vi.fn(async (_reason?: unknown) => undefined),
  } satisfies WebWritable;
  const pickers = {
    showOpenFilePicker: vi.fn(async () => [
      { getFile: async () => new File([new Uint8Array([0, 255, 42])], 'binary.bin') },
    ]),
    showSaveFilePicker: vi.fn(async () => ({
      name: 'saved.bin',
      createWritable: async () => stream,
    })),
  };
  const messageListeners = new Set<(event: WebWorkerMessage) => void>();
  const active = {};
  const persistent: Array<{ tag: string; data: unknown; closed: boolean; close(): void }> = [];
  const worker = {
    registration: {
      active,
      showNotification: vi.fn(async (_title: string, data: { tag: string; data: unknown }) => {
        persistent.push({
          tag: data.tag,
          data: data.data,
          closed: false,
          close() {
            this.closed = true;
          },
        });
      }),
      getNotifications: vi.fn(async ({ tag }: { tag: string }) =>
        persistent.filter((notice) => notice.tag === tag && !notice.closed),
      ),
    },
    messages: {
      addEventListener: vi.fn((_type: 'message', listener: (event: WebWorkerMessage) => void) => {
        messageListeners.add(listener);
      }),
      removeEventListener: vi.fn(
        (_type: 'message', listener: (event: WebWorkerMessage) => void) => {
          messageListeners.delete(listener);
        },
      ),
    },
  } satisfies WebNotificationWorker;
  const environment = {
    secureContext: options.secure !== false,
    clipboard: clipboardApi,
    Notification: FakeNotice,
    matchMedia: vi.fn(() => media),
    pickers,
  } satisfies WebEnvironment;
  const host = createWebAppHost({
    appId: 'dev.kgx.web',
    environment,
    ...(options.worker ? { serviceWorker: worker } : {}),
  });
  return {
    host,
    environment,
    api: FakeNotice,
    notices,
    media,
    mediaListeners,
    clipboardApi,
    pickers,
    stream,
    worker,
    persistent,
    messageListeners,
    saved: () => saved,
    clearClipboard() {
      clipboard = null;
    },
    message(data: unknown, source: unknown = active) {
      for (const listener of messageListeners) listener({ data, source });
    },
    changeAppearance(matches: boolean) {
      media.matches = matches;
      for (const listener of mediaListeners) listener({ matches });
    },
  };
}
