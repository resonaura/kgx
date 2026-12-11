/* SPDX-License-Identifier: Apache-2.0. */
import { operatingSystemOf, type Engine, type OperatingSystem } from './target.js';

/** What the running app is on. Adapters (`@kgx/app/electron`, mobile, legacy) may set it exactly. */
export interface PlatformInfo {
  readonly os: OperatingSystem;
  readonly engine: Engine;
  /** The OS version when the engine reports one; undefined when it is unknown, never guessed. */
  readonly version?: string;
}

/** The global shape this module reads, so detection works in Bun, Node, Electron and browsers. */
interface RuntimeGlobals {
  readonly process?: {
    readonly platform?: string;
    readonly versions?: Readonly<Record<string, string | undefined>>;
  };
  readonly navigator?: { readonly product?: string; readonly userAgent?: string };
  readonly document?: unknown;
  readonly Bun?: unknown;
}

let configured: PlatformInfo | undefined;

function operatingSystemOfAgent(agent: string): OperatingSystem | undefined {
  if (/Macintosh|Mac OS X/.test(agent)) return 'macos';
  if (/Windows/.test(agent)) return 'windows';
  if (/Linux|X11/.test(agent)) return 'linux';
  return undefined;
}
const capabilities = new Map<string, boolean>();

/**
 * Detects the platform from the runtime. Electron is recognised by `process.versions.electron`,
 * or in a renderer without Node by `Electron/` in its user agent; React Native by
 * `navigator.product`; a browser by `document`; and the native engine by Bun or Node on a desktop
 * OS. Returns undefined when nothing matches.
 */
export function detectPlatform(globals: RuntimeGlobals = globalThis): PlatformInfo | undefined {
  const versions = globals.process?.versions;
  const desktop = operatingSystemOf(globals.process?.platform ?? '');
  if (versions?.electron && desktop) return { os: desktop, engine: 'electron' };
  const agent = globals.navigator?.userAgent ?? '';
  const rendererOs = / Electron\//.test(agent) ? operatingSystemOfAgent(agent) : undefined;
  if (rendererOs) return { os: rendererOs, engine: 'electron' };
  if (globals.navigator?.product === 'ReactNative') {
    // Mobile adapters set the exact OS; a bare React Native runtime is reported by its user agent.
    return { os: /android/i.test(agent) ? 'android' : 'ios', engine: 'mobile' };
  }
  if ((globals.Bun !== undefined || versions?.node) && desktop)
    return { os: desktop, engine: 'native' };
  if (globals.document !== undefined) return { os: 'web', engine: 'web' };
  return undefined;
}

/** Sets the platform exactly; an engine adapter calls it once at startup. */
export function configurePlatform(info: PlatformInfo): void {
  configured = info;
}

/** The running platform. Throws when it was neither configured nor detectable. */
export function currentPlatform(): PlatformInfo {
  const info = configured ?? detectPlatform();
  if (!info) {
    throw new Error('KazumiGX could not detect the platform; call configurePlatform() at startup.');
  }
  return info;
}

/**
 * Records what this platform supports. Adapters register their services here; an app may add its
 * own. Later registrations of the same name win.
 */
export function registerCapabilities(entries: Readonly<Record<string, boolean>>): void {
  for (const [name, supported] of Object.entries(entries)) capabilities.set(name, supported);
}

/** Whether a capability is supported. Unknown capabilities are unsupported (deny by default). */
export function has(capability: string): boolean {
  return capabilities.get(capability) ?? false;
}

/** The running platform with capability lookup: `platform.os`, `platform.engine`, `platform.has()`. */
export const platform = {
  get os(): OperatingSystem {
    return currentPlatform().os;
  },
  get engine(): Engine {
    return currentPlatform().engine;
  },
  get version(): string | undefined {
    return currentPlatform().version;
  },
  has,
};

/** Clears configuration and capabilities; for tests. */
export function resetPlatform(): void {
  configured = undefined;
  capabilities.clear();
}
