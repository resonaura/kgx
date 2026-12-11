/* SPDX-License-Identifier: Apache-2.0. */

/** Operating systems a KazumiGX app targets. `web` is the browser. */
export const OPERATING_SYSTEMS = ['macos', 'windows', 'linux', 'ios', 'android', 'web'] as const;
export type OperatingSystem = (typeof OPERATING_SYSTEMS)[number];

/**
 * Engines that run an app. `native` is the KazumiGX engine (Bun, KGX renderer), `web` the browser
 * build, `mobile` Expo and React Native, `legacy` the Windows 95–XP host.
 */
export const ENGINES = ['native', 'electron', 'web', 'mobile', 'legacy'] as const;
export type Engine = (typeof ENGINES)[number];

/**
 * Engines that get their own file suffix. The native engine is the default, so its code lives in
 * the base file; `web` and `mobile` are covered by the OS suffixes. There is no `.native` suffix:
 * Metro reserves it for "any mobile platform".
 */
export const SUFFIXED_ENGINES = ['electron', 'legacy'] as const satisfies readonly Engine[];

export interface Target {
  readonly os: OperatingSystem;
  readonly engine?: Engine;
}

export function isOperatingSystem(value: string): value is OperatingSystem {
  return (OPERATING_SYSTEMS as readonly string[]).includes(value);
}

export function isEngine(value: string): value is Engine {
  return (ENGINES as readonly string[]).includes(value);
}

/** Maps Node's `process.platform` to an OS, or undefined for one KazumiGX does not target. */
export function operatingSystemOf(nodePlatform: string): OperatingSystem | undefined {
  if (nodePlatform === 'darwin') return 'macos';
  if (nodePlatform === 'win32') return 'windows';
  if (nodePlatform === 'linux') return 'linux';
  if (nodePlatform === 'android') return 'android';
  return undefined;
}

/**
 * File suffixes to try for a target, most specific first, ending with `''` (the base file).
 * `camera` on macOS under Electron tries `camera.macos.electron`, `camera.macos`,
 * `camera.electron`, then `camera`: the OS wins over the engine, as in React Native.
 */
export function platformSuffixes(target: Target): readonly string[] {
  const engine = engineSuffix(target.engine);
  return engine
    ? [`.${target.os}.${engine}`, `.${target.os}`, `.${engine}`, '']
    : [`.${target.os}`, ''];
}

function engineSuffix(engine: Engine | undefined): string | undefined {
  return engine && (SUFFIXED_ENGINES as readonly string[]).includes(engine) ? engine : undefined;
}

/** Every suffix a project may use, for finding platform files. */
export function allPlatformSuffixes(): readonly string[] {
  const suffixes = new Set<string>();
  for (const os of OPERATING_SYSTEMS) {
    suffixes.add(`.${os}`);
    for (const engine of SUFFIXED_ENGINES) suffixes.add(`.${os}.${engine}`);
  }
  for (const engine of SUFFIXED_ENGINES) suffixes.add(`.${engine}`);
  return [...suffixes];
}

/** Package export conditions for a target, most specific first: `kgx-macos-electron`, `kgx-macos`, … */
export function platformConditions(target: Target): readonly string[] {
  return platformSuffixes(target)
    .filter((suffix) => suffix !== '')
    .map((suffix) => `kgx-${suffix.slice(1).replace('.', '-')}`);
}

/** Parses `macos`, `macos/electron` or `windows/legacy`, reporting what is wrong. */
export function parseTarget(text: string): Target {
  const [os, engine, extra] = text.split('/');
  if (extra !== undefined || !os) throw new Error(`Invalid target "${text}": use os or os/engine.`);
  if (!isOperatingSystem(os)) {
    throw new Error(`Unknown OS "${os}" in "${text}"; expected ${OPERATING_SYSTEMS.join(', ')}.`);
  }
  if (engine === undefined) return { os };
  if (!isEngine(engine)) {
    throw new Error(`Unknown engine "${engine}" in "${text}"; expected ${ENGINES.join(', ')}.`);
  }
  return { os, engine };
}
