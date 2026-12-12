/* SPDX-License-Identifier: Apache-2.0. */
import { spawn } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  app,
  BrowserWindow,
  ClipboardItem,
  clipboard,
  dialog,
  nativeTheme,
  Notification,
  ipcMain,
} from 'electron';
import { ElectronIpcRouter } from '../../electron/src/ipc.js';
import {
  bindElectronAppHost,
  captureElectronLaunch,
  createElectronMainHost,
} from '../src/electron/main.js';
import type { SecretEntry } from '../src/native/index.js';
import { drivenShell } from './drive.js';

// Run by verify/run.ts in an actual window, never by the unit-test runner.
const directory = process.argv[2];
if (!directory) throw new Error('Pass the verification artifact directory.');
app.setName('KazumiGX app conformance');
// The task's own profile, so the single-instance lock is shared only with the check's own launch.
app.setPath('userData', join(directory, 'profile'));
// Before ready: the URL this process was started with (from verify/run.ts) must not be lost.
const launch = captureElectronLaunch(app, { schemes: ['kgx-conformance'] });
let finish: ((code: number, viaPort?: boolean) => Promise<void>) | undefined;
const timer = setTimeout(() => {
  console.error('Electron app conformance timed out.');
  if (finish) void finish(1);
  else app.exit(1);
}, 30_000);

async function run() {
  // A second launch hands its URL to the first instance and quits without opening anything.
  if (!(await launch.instance.requestLock())) {
    clearTimeout(timer);
    console.log('Second launch forwarded to the running instance.');
    app.quit();
    return;
  }
  await app.whenReady();
  // Materialize every format before changing the clipboard, including images and bookmarks.
  const previous = await Promise.all(
    (await clipboard.read()).map(
      async (item) =>
        new ClipboardItem(
          Object.fromEntries(
            await Promise.all(
              item.types.map(async (type) => [type, await item.getType(type)] as const),
            ),
          ),
        ),
    ),
  );
  const window = new BrowserWindow({
    width: 850,
    height: 450,
    show: true,
    webPreferences: {
      preload: join(directory, 'preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  const router = new ElectronIpcRouter(ipcMain);
  router.attach(window);
  const secrets = new Map<string, string>();
  await writeFile(join(directory, 'picked.bin'), new Uint8Array([0, 255, 41, 0, 1]));
  const host = await createElectronMainHost({
    window,
    appId: 'dev.kgx.conformance',
    // Pick only task-owned files. Real filesystem + IPC; native dialog panels are manual checks.
    launch,
    electron: {
      ...drivenShell((line) => console.log(line)),
      clipboard,
      nativeTheme,
      Notification,
      dialog: {
        ...dialog,
        showOpenDialog: async () => ({
          canceled: false,
          filePaths: [join(directory, 'picked.bin')],
        }),
        showSaveDialog: async () => ({ canceled: false, filePath: join(directory, 'saved.bin') }),
      },
    },
    // Tests prove IPC round trips; the real OS keyring needs the owner's manual check in K9.2e.
    secrets: async (_service, account): Promise<SecretEntry> => ({
      getPassword: async () => secrets.get(account) ?? null,
      setPassword: async (value) => {
        secrets.set(account, value);
      },
      deleteCredential: async () => secrets.delete(account),
    }),
  });
  const stop = bindElectronAppHost(router, host);
  let finishing = false;
  // viaPort: the renderer finished its checks, so quit through the port whatever they found.
  finish = async (code, viaPort = false) => {
    if (finishing) return;
    finishing = true;
    try {
      if (previous.length) await clipboard.write(previous);
      else clipboard.clear();
    } catch (error) {
      console.error('Clipboard restoration failed:', error);
      code = 1;
    }
    if (viaPort) {
      // Quit through the port: the renderer's before-quit listener retitles the window first.
      let title = '';
      window.once('close', () => {
        title = window.getTitle();
      });
      app.once('will-quit', (event) => {
        clearTimeout(timer);
        const waited = title === 'KazumiGX quitting';
        if (waited) console.log('Quit waited for the renderer before-quit listener: PASS');
        else console.error(`Quit did not wait for the renderer listener (title: ${title}).`);
        if (waited && code === 0) return;
        event.preventDefault();
        app.exit(1);
      });
      await launch.lifecycle.quit();
      return;
    }
    clearTimeout(timer);
    stop();
    host.dispose();
    router.dispose();
    window.destroy();
    app.exit(code);
  };
  window.webContents.on('preload-error', (_, _path, error) => {
    console.error(error);
    void finish?.(1);
  });
  window.webContents.on('console-message', (details) => {
    void checkMessage(details.message).catch(async (error: unknown) => {
      console.error(error);
      await finish?.(1);
    });
  });
  async function checkMessage(message: string) {
    if (!message.startsWith('KGX_APP_CHECK ')) return;
    console.log(message);
    const result: unknown = JSON.parse(message.slice('KGX_APP_CHECK '.length));
    const ok = typeof result === 'object' && result !== null && Reflect.get(result, 'ok') === true;
    if (window.getTitle() !== 'KazumiGX conformance')
      throw new Error('Window title did not change.');
    // Another real window with the same preload cannot invoke this window's host.
    const intruder = new BrowserWindow({
      show: false,
      webPreferences: {
        preload: join(directory, 'preload.cjs'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    await intruder.loadFile(join(directory, 'intruder.html'));
    const refused = await intruder.webContents.executeJavaScript(
      'window.kgxApp.describe().then(() => false, () => true)',
    );
    intruder.destroy();
    if (refused !== true) throw new Error('Another window reached the host.');
    const saved = new Uint8Array(await readFile(join(directory, 'saved.bin')));
    if (saved.length !== 5 || saved[0] !== 0 || saved[1] !== 255 || saved[4] !== 1)
      throw new Error('File bytes did not survive the renderer/preload/main round trip.');
    const image = await window.webContents.capturePage();
    await writeFile(join(directory, 'window.png'), image.toPNG());
    console.log(
      `Real window, binary file round trip and sender isolation PASS; screenshot: ${join(directory, 'window.png')}`,
    );
    await finish?.(ok ? 0 : 1, true);
  }
  await window.loadFile(join(directory, 'index.html'));
  // A real second launch of this app, with its own deep link; it must reach this renderer.
  const second = spawn(
    process.execPath,
    [process.argv[1] ?? '', directory, 'kgx-conformance://second'],
    {
      stdio: 'inherit',
    },
  );
  second.once('exit', (code) => {
    if (code !== 0) console.error(`The second launch exited with ${code}.`);
  });
}

run().catch(async (error: unknown) => {
  console.error(error);
  if (finish) await finish(1);
  else {
    clearTimeout(timer);
    app.exit(1);
  }
});
