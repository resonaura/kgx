/* SPDX-License-Identifier: Apache-2.0. */
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { app, BrowserWindow, ClipboardItem, clipboard, session } from 'electron';

const directory = process.argv[2];
if (!directory) throw new Error('Pass the verification artifact directory.');
app.setPath('userData', join(directory, 'profile'));
app.setName('KazumiGX web verification');
let finish: ((code: number) => Promise<void>) | undefined;
const timeout = setTimeout(() => {
  console.error('Web browser verification timed out.');
  if (finish) void finish(1);
  else app.exit(1);
}, 40_000);

async function run() {
  await app.whenReady();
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
  const marker = `kgx-web-probe-${crypto.randomUUID()}`;
  const pages = new Map<string, { body: Buffer; type: string }>();
  for (const [route, name, type] of [
    ['/', 'index.html', 'text/html'],
    ['/renderer.js', 'renderer.js', 'application/javascript'],
    ['/scope.js', 'scope.js', 'application/javascript'],
  ])
    pages.set(route, { body: await readFile(join(directory, name)), type });
  const server = createServer((request, response) => {
    const page = pages.get(request.url ?? '');
    response.writeHead(page ? 200 : 404, { 'Content-Type': page?.type ?? 'text/plain' });
    response.end(page?.body);
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('No loopback address.');
  const origin = `http://127.0.0.1:${address.port}`;
  const isolated = session.fromPartition(`web-probe-${crypto.randomUUID()}`);
  const allowed = (permission: string, requestingOrigin: string) =>
    requestingOrigin === origin &&
    ['clipboard-read', 'clipboard-sanitized-write', 'deprecated-sync-clipboard-read'].includes(
      permission,
    );
  isolated.setPermissionCheckHandler((_contents, permission, requestingOrigin) =>
    allowed(permission, requestingOrigin),
  );
  isolated.setPermissionRequestHandler((_contents, permission, callback, details) =>
    callback(allowed(permission, new URL(details.requestingUrl).origin)),
  );
  const window = new BrowserWindow({
    width: 850,
    height: 450,
    show: true,
    webPreferences: {
      session: isolated,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  let finishing = false;
  finish = async (code) => {
    if (finishing) return;
    finishing = true;
    clearTimeout(timeout);
    try {
      await writeFile(
        join(directory, 'window.png'),
        (await window.webContents.capturePage()).toPNG(),
      );
    } catch (error) {
      console.error('Capturing verification window failed:', error);
      code = 1;
    }
    try {
      // Restore only while the task still owns the clipboard; preserve a user's newer copy.
      if ((await clipboard.readText()) === marker) {
        if (previous.length) await clipboard.write(previous);
        else clipboard.clear();
      }
    } catch (error) {
      console.error('Clipboard restoration failed:', error);
      code = 1;
    }
    window.destroy();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    app.exit(code);
  };
  await writeFile(join(directory, 'picked.bin'), new Uint8Array([0, 255, 42, 0]));
  await window.loadURL(origin);
  window.focus();
  const call = (method: string, argument?: string, gesture = false) => {
    console.log(`Checking ${method}`);
    return window.webContents.executeJavaScript(
      `window.webProbe.${method}(${argument === undefined ? '' : JSON.stringify(argument)})`,
      gesture,
    );
  };
  await call('initialize');
  const debuggerApi = window.webContents.debugger;
  debuggerApi.attach('1.3');
  await debuggerApi.sendCommand('Page.enable');
  // The async Clipboard API needs a focused document; another app may hold the OS focus.
  await debuggerApi.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true });
  await debuggerApi.sendCommand('Page.setInterceptFileChooserDialog', { enabled: true });
  const chosen = new Promise<void>((resolve, reject) => {
    debuggerApi.on('message', (_event, method, params) => {
      if (method !== 'Page.fileChooserOpened') return;
      void debuggerApi
        .sendCommand('DOM.setFileInputFiles', {
          backendNodeId: Reflect.get(params, 'backendNodeId'),
          files: [join(directory, 'picked.bin')],
        })
        .then(() => resolve(), reject);
    });
  });
  await call('startOpen', undefined, true);
  await chosen;
  await call('finishOpen');
  await call('save');
  await call('clipboard', marker, true);
  await debuggerApi.sendCommand('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-color-scheme', value: 'light' }],
  });
  await call('beginAppearance');
  await debuggerApi.sendCommand('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-color-scheme', value: 'dark' }],
  });
  await call('finishAppearance');
  await call('deniedNotification', undefined, true);
  await call('worker');
  const passed: unknown = await call('finish');
  await writeFile(join(directory, 'window.png'), (await window.webContents.capturePage()).toPNG());
  console.log('KGX_WEB_CHECK', JSON.stringify({ ok: true, passed }));
  console.log(`Screenshot: ${join(directory, 'window.png')}`);
  await finish(0);
}
run().catch(async (error: unknown) => {
  console.error(error);
  if (finish) await finish(1);
  else {
    clearTimeout(timeout);
    app.exit(1);
  }
});
