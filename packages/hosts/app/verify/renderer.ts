/* SPDX-License-Identifier: Apache-2.0. */
import { createElectronAppHost, type ElectronAppBridge } from '../src/electron/index.js';
import { fileDialogs } from '../src/index.js';
import { appHostConformance } from '../src/testing/index.js';

declare global {
  interface Window {
    kgxApp: ElectronAppBridge;
  }
}

/** The next value a subscription delivers, or a rejection after five seconds. */
function next<T>(subscribe: (listener: (value: T) => void) => () => void, label: string) {
  return new Promise<T>((resolve, reject) => {
    const timeout = setTimeout(() => {
      stop();
      reject(new Error(`${label} did not arrive.`));
    }, 5000);
    const stop = subscribe((value) => {
      clearTimeout(timeout);
      stop();
      resolve(value);
    });
  });
}

async function trayIcon(): Promise<Uint8Array> {
  const canvas = new OffscreenCanvas(22, 22);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('No 2D canvas for the tray icon.');
  context.fillRect(5, 5, 12, 12);
  return new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer());
}

async function run() {
  const host = await createElectronAppHost(window.kgxApp);
  const passed: string[] = [];
  const failed: Array<{ name: string; message: string }> = [];
  try {
    if (typeof window.kgxApp !== 'object' || 'process' in window || 'require' in window)
      throw new Error('Renderer isolation failed.');
    for (const check of appHostConformance({ create: () => host })) {
      try {
        await check.run();
        passed.push(check.name);
      } catch (error) {
        failed.push({
          name: check.name,
          message: error instanceof Error ? error.message : 'Check failed.',
        });
      }
    }
    const files = fileDialogs(host);
    const selected = await files.open();
    const bytes = selected?.[0]?.bytes;
    if (!bytes || selected?.[0]?.name !== 'picked.bin' || bytes[0] !== 0 || bytes[1] !== 255)
      throw new Error('Main did not return the selected binary file.');
    const saved = await files.save({ title: 'Save', defaultName: 'saved.bin' }, bytes);
    if (saved?.name !== 'saved.bin') throw new Error('File save did not complete.');
    passed.push('portable file bytes cross the isolated preload in both directions');
    const requests: unknown[] = [];
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(new Error(`Launch requests: ${JSON.stringify(requests)}`)),
        15_000,
      );
      host.launch.onOpen((request) => {
        requests.push(request);
        if (requests.length < 2) return;
        clearTimeout(timeout);
        resolve();
      });
    });
    const expected = [
      { kind: 'url', url: 'kgx-conformance://probe' },
      { kind: 'url', url: 'kgx-conformance://second' },
    ];
    if (JSON.stringify(requests) !== JSON.stringify(expected))
      throw new Error(`Launch requests: ${JSON.stringify(requests)}`);
    passed.push('the launch deep link and a second launch reach the renderer, in order');
    const steps: Array<readonly [string, () => Promise<void>]> = [
      [
        'the application menu is installed, and its item reaches the renderer',
        async () => {
          const selected = next<string>(host.applicationMenu.onSelect, 'The menu item');
          await host.applicationMenu.set([
            { type: 'role', role: 'appMenu' },
            { type: 'role', role: 'editMenu' },
            {
              type: 'submenu',
              label: 'Conformance',
              items: [
                { id: 'conformance', label: 'Conformance item', accelerator: 'CmdOrCtrl+Shift+K' },
              ],
            },
          ]);
          if ((await selected) !== 'conformance') throw new Error('Another menu item arrived.');
        },
      ],
      [
        'a tray icon from PNG bytes shows its menu, whose item reaches the renderer',
        async () => {
          const selected = next<string>(host.tray.onSelect, 'The tray item');
          await host.tray.set({
            icon: await trayIcon(),
            template: true,
            tooltip: 'KazumiGX conformance',
            items: [{ id: 'tray', label: 'Tray item' }],
          });
          if ((await selected) !== 'tray') throw new Error('Another tray item arrived.');
          await host.tray.remove();
        },
      ],
      [
        "a lock event on Electron's powerMonitor reaches the renderer",
        async () => {
          const event = next<string>(host.power.onChange, 'The power event');
          await host.power.idleSeconds();
          if ((await event) !== 'lock') throw new Error('Another power event arrived.');
        },
      ],
    ];
    for (const [name, step] of steps) {
      try {
        await step();
        passed.push(name);
      } catch (error) {
        failed.push({ name, message: error instanceof Error ? error.message : 'Check failed.' });
      }
    }
    host.lifecycle.onBeforeQuit(() => host.window.setTitle('KazumiGX quitting'));
    const scheme = await host.appearance.colorScheme();
    document.body.textContent = `KazumiGX · Electron · ${host.platform.os} · ${scheme}\n${passed.join('\n')}\n${failed.map((check) => `FAIL: ${check.name}: ${check.message}`).join('\n')}`;
    console.log(`KGX_APP_CHECK ${JSON.stringify({ ok: failed.length === 0, passed, failed })}`);
  } catch (error) {
    // On success the host stays up: main quits through it and waits for the listener above.
    host.dispose();
    throw error;
  }
}

run().catch((error: unknown) =>
  console.log(
    `KGX_APP_CHECK ${JSON.stringify({
      ok: false,
      message: error instanceof Error ? error.message : 'Renderer check failed.',
    })}`,
  ),
);
