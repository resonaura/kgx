/* SPDX-License-Identifier: Apache-2.0. */
import { EventEmitter } from 'node:events';
import { vi } from 'vitest';
import type { NotificationConstructorOptions } from 'electron';
import { FakeIpcMain, FakeWindow } from '../../../electron/test/fake.js';
import { ElectronIpcRouter } from '../../../electron/src/ipc.js';
import {
  createElectronMainHost,
  bindElectronAppHost,
  type ElectronLaunch,
  type ElectronMainApis,
  type ElectronShellApis,
} from '../../src/electron/main.js';
import { createElectronAppBridge } from '../../src/electron/preload.js';
import { createElectronAppHost } from '../../src/electron/index.js';
import type { SecretEntry } from '../../src/native/index.js';

class AppWindow extends FakeWindow {
  title = 'Test';
  setTitle = vi.fn((value: string) => {
    this.title = value;
  });
  show = vi.fn();
  focus = vi.fn();
  getContentSize(): number[] {
    return [800, 600];
  }
}

export async function fixture(
  options: {
    keyring?: boolean;
    notifications?: boolean;
    pendingNotification?: boolean;
    launch?: ElectronLaunch;
    /** Electron's menu, tray and power APIs; left out, those services are unsupported. */
    shell?: ElectronShellApis;
  } = {},
) {
  const notices: FakeNotice[] = [];
  class FakeNotice extends EventEmitter {
    closed = false;
    constructor(readonly options: NotificationConstructorOptions) {
      super();
      notices.push(this);
    }
    static isSupported() {
      return options.notifications !== false;
    }
    show() {
      if (!options.pendingNotification) this.emit('show');
    }
    close() {
      this.closed = true;
      this.emit('close');
    }
  }
  let text: string | null = null;
  const nativeTheme = Object.assign(new EventEmitter(), { shouldUseDarkColors: true });
  const api = {
    nativeTheme,
    Notification: FakeNotice,
    clipboard: {
      readText: vi.fn(async () => text ?? ''),
      writeText: vi.fn(async (value: string) => {
        text = value;
      }),
      has: vi.fn(async (_format: string) => text !== null),
    },
    dialog: {
      showOpenDialog: vi.fn(async () => ({ canceled: false, filePaths: ['/tmp/a.txt'] })),
      showSaveDialog: vi.fn(async () => ({ canceled: false, filePath: '/tmp/saved.txt' })),
    },
  } satisfies ElectronMainApis;
  const secrets = new Map<string, string>();
  const openSecret = vi.fn(async (service: string, account: string): Promise<SecretEntry> => {
    const key = `${service}\0${account}`;
    return {
      getPassword: async () => secrets.get(key) ?? null,
      setPassword: async (value) => {
        secrets.set(key, value);
      },
      deleteCredential: async () => secrets.delete(key),
    };
  });
  const window = new AppWindow();
  const main = await createElectronMainHost({
    window: window as never,
    appId: 'dev.kgx.test',
    electron: { ...api, ...options.shell },
    platform: { os: 'macos', engine: 'electron' },
    ...(options.keyring === false ? {} : { secrets: openSecret }),
    ...(options.launch ? { launch: options.launch } : {}),
  });
  const ipcMain = new FakeIpcMain();
  const router = new ElectronIpcRouter(ipcMain as never);
  router.attach(window as never);
  class RendererIpc extends EventEmitter {
    async invoke(channel: string, ...args: unknown[]) {
      return structuredClone(
        await ipcMain.invoke(window.webContents, channel, ...structuredClone(args)),
      );
    }
  }
  const ipc = new RendererIpc();
  window.webContents.send.mockImplementation((channel, payload) => {
    ipc.emit(channel, {}, structuredClone(payload));
  });
  const unbind = bindElectronAppHost(router, main);
  const bridge = createElectronAppBridge(ipc as never);
  const host = await createElectronAppHost(bridge);
  return {
    host,
    main,
    bridge,
    window,
    api,
    notices,
    ipc,
    ipcMain,
    router,
    unbind,
    openSecret,
    clearClipboard() {
      text = null;
    },
    dispose() {
      host.dispose();
      unbind();
      main.dispose();
      router.dispose();
    },
  };
}
