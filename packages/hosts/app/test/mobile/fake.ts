/* SPDX-License-Identifier: Apache-2.0. */
import { vi } from 'vitest';
import {
  createMobileAppHost,
  type MobileModules,
  type MobileNoticeResponse,
  type MobileNotifications,
  type MobilePermission,
} from '../../src/mobile/index.js';

export async function fixture(os: 'ios' | 'android' = 'ios') {
  let text: string | null = null;
  const clipboard = {
    hasStringAsync: vi.fn(async () => text !== null),
    getStringAsync: vi.fn(async () => text ?? ''),
    setStringAsync: vi.fn(async (value: string) => {
      text = value;
      return true;
    }),
  };
  const secrets = new Map<string, string>();
  const store = {
    isAvailableAsync: vi.fn(async () => true),
    getItemAsync: vi.fn(async (key: string) => secrets.get(key) ?? null),
    setItemAsync: vi.fn(async (key: string, value: string) => {
      secrets.set(key, value);
    }),
    deleteItemAsync: vi.fn(async (key: string) => {
      secrets.delete(key);
    }),
  };
  let scheme: string | null = 'dark';
  const mediaListeners = new Set<(event: { colorScheme: string | null | undefined }) => void>();
  const appearance = {
    getColorScheme: vi.fn(() => scheme),
    addChangeListener: vi.fn(
      (listener: (event: { colorScheme: string | null | undefined }) => void) => {
        mediaListeners.add(listener);
        return {
          remove: vi.fn(() => {
            mediaListeners.delete(listener);
          }),
        };
      },
    ),
  };
  const files = new Map<string, Uint8Array>([['cache://selected', new Uint8Array([0, 255, 42])]]);
  const names = new Set<string>();
  const write = vi.fn(async (uri: string, bytes: Uint8Array) => {
    files.set(uri, new Uint8Array(bytes));
  });
  const read = vi.fn(async (uri: string) => {
    const bytes = files.get(uri);
    if (!bytes) throw new Error('Missing file');
    return bytes;
  });
  class File {
    readonly name: string;
    constructor(readonly uri: string) {
      this.name = uri.slice(uri.lastIndexOf('/') + 1);
    }
    bytes() {
      return read(this.uri);
    }
    write(bytes: Uint8Array) {
      return write(this.uri, bytes);
    }
  }
  const directory = {
    list: vi.fn(() => [...names].map((name) => ({ name }))),
    createFile: vi.fn((name: string, _mime: string | null) => {
      names.add(name);
      return new File(`export://${name}`);
    }),
  };
  const pickDirectoryAsync = vi.fn(async () => directory);
  const picker = {
    getDocumentAsync: vi.fn(
      async (): Promise<
        { canceled: true } | { canceled: false; assets: { name: string; uri: string }[] }
      > => ({ canceled: false, assets: [{ name: 'selected.bin', uri: 'cache://selected' }] }),
    ),
  };
  const permission: { granted: boolean; canAskAgain: boolean; ios?: { status: number } } = {
    granted: true,
    canAskAgain: true,
  };
  const responseListeners = new Set<(event: MobileNoticeResponse) => void>();
  const scheduled = new Map<
    string,
    Parameters<MobileNotifications['scheduleNotificationAsync']>[0]
  >();
  const notifications = {
    DEFAULT_ACTION_IDENTIFIER: 'default',
    AndroidImportance: { DEFAULT: 3 },
    IosAuthorizationStatus: { PROVISIONAL: 3, EPHEMERAL: 4 },
    getPermissionsAsync: vi.fn(async (): Promise<MobilePermission> => ({ ...permission })),
    requestPermissionsAsync: vi.fn(async (): Promise<MobilePermission> => ({ ...permission })),
    setNotificationChannelAsync: vi.fn(
      async (_id: string, _channel: { name: string; importance: number }) => ({ id: _id }),
    ),
    setNotificationCategoryAsync: vi.fn(
      async (_id: string, _actions: { identifier: string; buttonTitle: string }[]) => ({
        identifier: _id,
      }),
    ),
    scheduleNotificationAsync: vi.fn(
      async (request: Parameters<MobileNotifications['scheduleNotificationAsync']>[0]) => {
        scheduled.set(request.identifier, request);
        return request.identifier;
      },
    ),
    cancelScheduledNotificationAsync: vi.fn(async (id: string) => {
      scheduled.delete(id);
    }),
    dismissNotificationAsync: vi.fn(async (_id: string) => undefined),
    addNotificationResponseReceivedListener: vi.fn(
      (listener: (event: MobileNoticeResponse) => void) => {
        responseListeners.add(listener);
        return {
          remove: vi.fn(() => {
            responseListeners.delete(listener);
          }),
        };
      },
    ),
  } satisfies MobileNotifications;
  const modules = {
    Platform: { OS: os, Version: os === 'ios' ? '20.0' : 40 },
    Clipboard: clipboard,
    SecureStore: store,
    Appearance: appearance,
    FileSystem: { File, Directory: { pickDirectoryAsync } },
    DocumentPicker: picker,
    Notifications: notifications,
  } satisfies MobileModules;
  const host = await createMobileAppHost({
    appId: 'dev.kgx.mobile',
    appName: 'Mobile probe',
    modules,
  });
  return {
    host,
    modules,
    clipboard,
    store,
    secrets,
    mediaListeners,
    picker,
    files,
    names,
    directory,
    read,
    write,
    pickDirectoryAsync,
    notifications,
    permission,
    responseListeners,
    scheduled,
    clearClipboard() {
      text = null;
    },
    changeScheme(value: string | null) {
      scheme = value;
      for (const listener of mediaListeners) listener({ colorScheme: value });
    },
    respond(
      id: string,
      actionIdentifier = 'default',
      data: unknown = { kgxApp: 'dev.kgx.mobile', kgxTag: 'a' },
    ) {
      for (const listener of responseListeners)
        listener({
          actionIdentifier,
          notification: { request: { identifier: id, content: { data } } },
        });
    },
  };
}
