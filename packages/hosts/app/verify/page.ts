/* SPDX-License-Identifier: Apache-2.0. */
import { fileDialogs } from '@kgx/app';
import { createWebAppHost } from '@kgx/app/web';

const appId = 'dev.kgx.web-probe';
const host = createWebAppHost({ appId });
let selected: ReturnType<ReturnType<typeof fileDialogs>['open']> | undefined;
let changed: Promise<string> | undefined;
let stopAppearance: (() => void) | undefined;
let filesHost: ReturnType<typeof createWebAppHost> | undefined;
const passed: string[] = [];
function assert(value: boolean, name: string) {
  if (!value) throw new Error(`${name} failed.`);
  passed.push(name);
  document.body.textContent = passed.map((label) => `PASS ${label}`).join('\n');
  document.body.style.whiteSpace = 'pre-line';
}
const probe = {
  async initialize() {
    assert(
      typeof Reflect.get(window, 'process') === 'undefined' && !Reflect.has(window, 'require'),
      'no Node or preload',
    );
    assert(isSecureContext, 'secure loopback context');
    const directory = await navigator.storage.getDirectory();
    const handle = await directory.getFileHandle('saved.bin', { create: true });
    filesHost = createWebAppHost({
      appId,
      environment: {
        secureContext: isSecureContext,
        document,
        userActivation: navigator.userActivation,
        // Controlled selection, real FileSystemWritableFileStream and origin-private storage.
        pickers: { showSaveFilePicker: async () => handle },
      },
    });
  },
  startOpen() {
    if (!filesHost) throw new Error('File host not initialized.');
    selected = fileDialogs(filesHost).open({ multiple: true });
    return true;
  },
  async finishOpen() {
    const files = await selected;
    assert(
      files?.length === 1 &&
        files[0]?.name === 'picked.bin' &&
        [...files[0].bytes].join() === '0,255,42,0',
      'HTML input and binary FileList import',
    );
    assert(document.querySelectorAll('input[type=file]').length === 0, 'picker DOM cleanup');
  },
  async save() {
    if (!filesHost) throw new Error('File host not initialized.');
    const result = await fileDialogs(filesHost).save(
      { title: 'Save', defaultName: 'saved.bin' },
      new Uint8Array([0, 255, 42, 0]),
    );
    const directory = await navigator.storage.getDirectory();
    const handle = await directory.getFileHandle('saved.bin');
    const bytes = new Uint8Array(await (await handle.getFile()).arrayBuffer());
    assert(
      result?.name === 'saved.bin' && [...bytes].join() === '0,255,42,0',
      'committed binary OPFS write',
    );
  },
  async clipboard(marker: string) {
    await host.clipboard.writeText(marker);
    assert((await host.clipboard.readText()) === marker, 'real browser clipboard round trip');
  },
  async beginAppearance() {
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
    assert((await host.appearance.colorScheme()) === 'light', 'initial emulated appearance');
    changed = new Promise((resolve) => {
      stopAppearance = host.appearance.onChange(resolve);
    });
  },
  async finishAppearance() {
    assert(
      (await changed) === 'dark' && (await host.appearance.colorScheme()) === 'dark',
      'real matchMedia changes',
    );
    stopAppearance?.();
  },
  async deniedNotification() {
    let denied = false;
    try {
      await host.notifications.notify({ tag: 'denied', title: 'Denied by test session' });
    } catch (error) {
      denied = error instanceof DOMException && error.name === 'NotAllowedError';
    }
    assert(denied, 'real browser notification denial');
  },
  async worker() {
    const registration = await navigator.serviceWorker.register('/scope.js');
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller)
      await new Promise<void>((resolve) =>
        navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), {
          once: true,
        }),
      );
    const workerHost = createWebAppHost({
      appId,
      serviceWorker: { registration, messages: navigator.serviceWorker },
    });
    try {
      const response = new Promise<boolean>((resolve) => {
        workerHost.notifications.onResponse((value) =>
          resolve(value.tag === 'transport' && value.actionId === 'open'),
        );
      });
      navigator.serviceWorker.controller?.postMessage({ type: 'probe-click' });
      assert(await response, 'real service worker response transport (simulated click)');
    } finally {
      workerHost.dispose();
      await registration.unregister();
    }
  },
  finish() {
    filesHost?.dispose();
    host.dispose();
    return passed;
  },
};
Reflect.set(window, 'webProbe', probe);
