/* SPDX-License-Identifier: Apache-2.0. */
import {
  SERVICE_NAMES,
  UnsupportedError,
  type AppHost,
  type ServiceName,
} from '../port/services.js';
import { fileDialogs } from '../port/files.js';

/** One check of the shared suite; `run` throws when the host fails it. */
export interface ConformanceCheck {
  readonly name: string;
  run(): Promise<void>;
}

export interface ConformanceOptions {
  /** A host for each check; checks may change clipboard text, secrets and the window title. */
  readonly create: () => AppHost | Promise<AppHost>;
}

/** Arguments to call each method with when proving an unsupported service rejects it. */
const SAMPLE_CALLS: Readonly<Record<ServiceName, Readonly<Record<string, readonly unknown[]>>>> = {
  window: {
    setTitle: ['KazumiGX'],
    activate: [],
    minimize: [],
    zoom: [],
    toggleFullscreen: [],
    state: [],
  },
  clipboard: { readText: [], writeText: ['KazumiGX'] },
  notifications: {
    notify: [{ tag: 'kgx', title: 'KazumiGX' }],
    dismiss: ['kgx'],
    onResponse: [() => {}],
  },
  dialogs: { openPaths: [], savePath: [{ title: 'Save', defaultName: 'kgx.txt' }] },
  secureStorage: { get: ['kgx'], set: ['kgx', 'secret'], delete: ['kgx'] },
  appearance: { colorScheme: [], onChange: [() => {}] },
  lifecycle: { quit: [], onBeforeQuit: [() => {}] },
  instance: { requestLock: [], onSecondLaunch: [() => {}] },
  launch: { onOpen: [() => {}] },
  applicationMenu: {
    set: [[{ type: 'submenu', label: 'File', items: [{ id: 'kgx', label: 'KazumiGX' }] }]],
    onSelect: [() => {}],
  },
  tray: {
    set: [{ icon: new Uint8Array([137, 80, 78, 71]) }],
    remove: [],
    onSelect: [() => {}],
    onClick: [() => {}],
  },
  power: { onBattery: [], idleSeconds: [], onChange: [() => {}] },
};

function fail(message: string): never {
  throw new Error(message);
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/** Calls a method by name, returning the error it threw or rejected with, if any. */
async function errorOf(
  target: unknown,
  method: string,
  args: readonly unknown[],
): Promise<unknown> {
  if (!isRecord(target)) fail('a service is not an object');
  const fn = target[method];
  if (typeof fn !== 'function') fail(`it has no ${method}()`);
  try {
    await fn.apply(target, args);
  } catch (error) {
    return error;
  }
  return undefined;
}

const unique = (label: string): string =>
  `kgx-conformance-${label}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/**
 * The suite every `@kgx/app` adapter runs, framework-free so any test runner can drive it:
 * `for (const check of appHostConformance({ create })) it(check.name, () => check.run())`.
 */
export function appHostConformance(options: ConformanceOptions): ConformanceCheck[] {
  const check = (name: string, run: (host: AppHost) => Promise<void>): ConformanceCheck => ({
    name,
    run: async () => run(await options.create()),
  });
  return [
    check('reports support for every service, with a reason when unsupported', async (host) => {
      for (const name of SERVICE_NAMES) {
        const support = host[name].support;
        if (support.supported) continue;
        if (!support.reason.trim()) fail(`${name} is unsupported without a reason`);
      }
    }),
    check('rejects every call to an unsupported service with UnsupportedError', async (host) => {
      for (const name of SERVICE_NAMES) {
        if (host[name].support.supported) continue;
        for (const [method, args] of Object.entries(SAMPLE_CALLS[name])) {
          const error = await errorOf(host[name], method, args);
          if (!(error instanceof UnsupportedError))
            fail(`${name}.${method}() did not fail with UnsupportedError`);
          if (
            error.service !== name ||
            error.os !== host.platform.os ||
            error.engine !== host.platform.engine
          ) {
            fail(`${name}.${method}() named ${error.service} on ${error.os} (${error.engine})`);
          }
        }
      }
    }),
    check('reads back the clipboard text it wrote', async (host) => {
      if (!host.clipboard.support.supported) return;
      const text = `${unique('clipboard')} ✓ 日本語`;
      await host.clipboard.writeText(text);
      const read = await host.clipboard.readText();
      if (read !== text) fail('clipboard contents differ from the text written by the check');
    }),
    check('stores, reads and deletes a secret', async (host) => {
      if (!host.secureStorage.support.supported) return;
      const account = unique('secret');
      await host.secureStorage.set(account, 's3cret');
      if ((await host.secureStorage.get(account)) !== 's3cret')
        fail('a stored secret did not read back');
      if (!(await host.secureStorage.delete(account)))
        fail('deleting a stored secret returned false');
      if ((await host.secureStorage.get(account)) !== null)
        fail('a deleted secret still reads back');
      if (await host.secureStorage.delete(account)) fail('deleting a missing secret returned true');
    }),
    check('reports the window state and takes a title', async (host) => {
      if (!host.window.support.supported) return;
      const state = await host.window.state();
      const sizes = [state.width, state.height, ...Object.values(state.insets)];
      if (!sizes.every((value) => Number.isFinite(value) && value >= 0))
        fail('window sizes are not finite');
      for (const flag of [state.active, state.fullscreen, state.maximized]) {
        if (typeof flag !== 'boolean') fail('window flags are not booleans');
      }
      await host.window.setTitle('KazumiGX conformance');
    }),
    check('posts and dismisses a notification and unsubscribes listeners', async (host) => {
      if (!host.notifications.support.supported) return;
      const unsubscribe = host.notifications.onResponse(() => {});
      if (typeof unsubscribe !== 'function')
        fail('onResponse() did not return an unsubscribe function');
      const tag = unique('notification');
      await host.notifications.notify({ tag, title: 'KazumiGX', body: 'Conformance check' });
      await host.notifications.dismiss(tag);
      unsubscribe();
    }),
    check('reports the color scheme', async (host) => {
      if (!host.appearance.support.supported) return;
      const scheme = await host.appearance.colorScheme();
      if (scheme !== 'light' && scheme !== 'dark') fail(`colorScheme() returned ${String(scheme)}`);
    }),
    check('reports portable file support and rejects unsupported file calls', async (host) => {
      const files = fileDialogs(host);
      for (const [method, support, args] of [
        ['open', files.openSupport, []],
        ['save', files.saveSupport, [{ title: 'Save', defaultName: 'kgx.bin' }, new Uint8Array()]],
      ] as const) {
        if (support.supported) continue;
        if (!support.reason.trim()) fail(`files.${method} is unsupported without a reason`);
        const error = await errorOf(files, method, args);
        if (
          !(error instanceof UnsupportedError) ||
          error.service !== 'dialogs' ||
          error.os !== host.platform.os ||
          error.engine !== host.platform.engine
        )
          fail(`files.${method} did not reject with UnsupportedError naming this platform`);
      }
    }),
    check('refuses malformed menus and tray options before showing them', async (host) => {
      const refused = (error: unknown) =>
        error instanceof Error && /Invalid (menu|tray)/.test(error.message);
      const cases: Array<readonly [string, unknown, string, readonly unknown[]]> = [
        ['applicationMenu', host.applicationMenu, 'set', [[{ type: 'role', role: 'format' }]]],
        ['tray', host.tray, 'set', [{ icon: 'kgx.png' }]],
      ];
      for (const [name, service, method, args] of cases) {
        if (!isRecord(service) || !isRecord(service.support) || !service.support.supported)
          continue;
        if (!refused(await errorOf(service, method, args)))
          fail(`${name}.${method}() accepted a malformed argument`);
      }
    }),
    check('reports the power source and idle time', async (host) => {
      if (!host.power.support.supported) return;
      if (typeof (await host.power.onBattery()) !== 'boolean')
        fail('onBattery() did not return a boolean');
      const idle = await host.power.idleSeconds();
      if (!Number.isFinite(idle) || idle < 0) fail(`idleSeconds() returned ${idle}`);
    }),
  ];
}
