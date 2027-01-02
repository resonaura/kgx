/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdir, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { rolldown } from 'rolldown';

/**
 * Keep React & KGX runtime singletons external so live hooks, KgxUiContext, and ShellContext
 * stay 100% shared across atomic hot-reloads inside the existing native window.
 */
const SINGLETON_EXTERNALS = [
  /^node:/,
  /^react($|\/)/,
  /^react-dom($|\/)/,
  /^@kgx\/ui($|\/)/,
  /^@kgx\/ir($|\/)/,
  /^@kgx\/host($|\/)/,
  /^@kgx\/shell($|\/)/,
  /^@kgx\/spaces($|\/)/,
  /^@kgx\/react($|\/)/,
  /^@kgx\/native($|\/)/,
  /^@kgx\/renderer-/,
  /^@kgx\/theme/,
  /^@kgx\/platform-/,
  /^@kgx\/yuzu-/,
  /^@kgx\/log($|\/)/,
  /^@kgx\/icons($|\/)/,
  /^@kgx\/maps($|\/)/,
  /^@kgx\/charts($|\/)/,
  /^@kgx\/app($|\/)/,
  /^@napi-rs\//,
  /^koffi$/,
];

let activeHotRoot: string | null = null;

async function ensureHotDir(repoRoot: string): Promise<string> {
  if (!activeHotRoot) {
    // Emit inside `apps/desktop/.cache/hmr` so Bun/Node resolves `@kgx/*` and `react` from workspace node_modules.
    activeHotRoot = resolve(repoRoot, 'apps/desktop/.cache/hmr', String(process.pid));
    await mkdir(activeHotRoot, { recursive: true });
  }
  return activeHotRoot;
}

export async function buildAtomicNativePatch(options: {
  readonly repoRoot: string;
  readonly entryRelative: string;
  readonly tag: string;
  readonly seq: number;
  /** When `true`, keeps `@kgx/desktop` external (fast UI-shell-only patch). */
  readonly externalizeDesktop?: boolean;
}): Promise<{ readonly moduleUrl: string; readonly durationMs: number }> {
  const started = performance.now();
  const hotRoot = await ensureHotDir(options.repoRoot);
  const input = resolve(options.repoRoot, options.entryRelative);
  const outFile = join(hotRoot, `${options.tag}-${options.seq}.mjs`);
  const external = options.externalizeDesktop
    ? [...SINGLETON_EXTERNALS, /^@kgx\/desktop($|\/)/]
    : SINGLETON_EXTERNALS;
  const bundle = await rolldown({
    input,
    external,
    platform: 'node',
    resolve: {
      conditionNames: ['development', 'node', 'import'],
    },
  });
  try {
    await bundle.write({
      file: outFile,
      format: 'esm',
      codeSplitting: false,
      sourcemap: 'inline',
    });
  } finally {
    await bundle.close();
  }
  return {
    moduleUrl: `${pathToFileURL(outFile).href}?seq=${options.seq}`,
    durationMs: Math.round(performance.now() - started),
  };
}

export async function cleanupAtomicPatchDir(): Promise<void> {
  if (!activeHotRoot) return;
  const dir = activeHotRoot;
  activeHotRoot = null;
  await rm(dir, { recursive: true, force: true }).catch(() => undefined);
}
