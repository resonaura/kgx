/* SPDX-License-Identifier: Apache-2.0. */
import type { Target } from '../target.js';
import { hostTarget, resolvePlatformFile } from './files.js';

export { hostTarget } from './files.js';
export { kgxPlatformBunRuntimePlugin, type RuntimeOptions } from './runtime.js';

/** Minimal structural type matching `BunPlugin`, so this module needs no `@types/bun`. */
export interface KgxPlatformBunPlugin {
  readonly name: string;
  setup(build: {
    onResolve(
      constraints: { readonly filter: RegExp },
      callback: (args: {
        readonly path: string;
        readonly importer: string;
      }) => { readonly path: string } | undefined,
    ): void;
  }): void;
}

/**
 * Resolves platform files (`camera.macos.ts`, `camera.windows.legacy.ts`, …) in `Bun.build`. The
 * target defaults to the host OS on the native engine. Pass `platformConditions(target)` as
 * `Bun.build`'s `conditions` too, so libraries can export per-platform entries. For `bun --hot`
 * and `bun run`, preload `kgxPlatformBunRuntimePlugin` instead.
 */
export function kgxPlatformBunPlugin(target: Target = hostTarget()): KgxPlatformBunPlugin {
  return {
    name: 'kgx-platform',
    setup(build) {
      build.onResolve({ filter: /^\.\.?\// }, (args) => {
        const path = resolvePlatformFile(args.path, args.importer, target);
        return path ? { path } : undefined;
      });
    },
  };
}
