/* SPDX-License-Identifier: Apache-2.0. */
import { createElectronAppHost, type ElectronAppBridge } from '../src/electron/index.js';
import { fileDialogs } from '../src/index.js';
import { appHostConformance } from '../src/testing/index.js';

declare global {
  interface Window {
    kgxApp: ElectronAppBridge;
  }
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
