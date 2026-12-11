/* SPDX-License-Identifier: Apache-2.0. */
import { readFileSync } from 'node:fs';
import { dirname, extname, resolve } from 'node:path';
import { platformSuffixes, type Target } from '../target.js';
import { findPlatformFiles, hostTarget, selfImportMessage } from './files.js';

type Loader = 'ts' | 'tsx' | 'js' | 'jsx';

/** The part of Bun's runtime this plugin uses, typed here so the package needs no `@types/bun`. */
interface BunTranspiler {
  scan(code: string): { exports: string[]; imports: Array<{ path: string }> };
}
interface BunRuntime {
  readonly Transpiler: new (options: { loader: Loader }) => BunTranspiler;
}

export interface KgxPlatformBunRuntimePlugin {
  readonly name: string;
  setup(build: {
    onLoad(
      constraints: { readonly filter: RegExp },
      callback: (args: { readonly path: string }) => { contents: string; loader: Loader },
    ): void;
  }): void;
}

export interface RuntimeOptions {
  readonly target?: Target;
  /** Directories scanned for platform files at startup; restart after adding one. */
  readonly directories?: readonly string[];
}

const SOURCE_EXTENSION = /\.(?:[mc]?[jt]sx?)$/;

function loaderOf(path: string): Loader {
  const extension = extname(path);
  if (extension === '.tsx') return 'tsx';
  if (extension === '.jsx') return 'jsx';
  return extension === '.ts' || extension === '.mts' ? 'ts' : 'js';
}

function bunRuntime(): BunRuntime {
  const bun = (globalThis as { Bun?: BunRuntime }).Bun;
  if (!bun) throw new Error('kgxPlatformBunRuntimePlugin runs only under Bun.');
  return bun;
}

const exactPath = (path: string): RegExp =>
  new RegExp(`^${path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);

/** Picks, for each base file, the most specific platform file for the target. */
export function platformFilesFor(
  target: Target,
  directories: readonly string[],
): Map<string, string> {
  const order = platformSuffixes(target);
  const chosen = new Map<string, { file: string; rank: number }>();
  for (const found of findPlatformFiles(directories)) {
    const rank = order.indexOf(found.suffix);
    if (!found.base || rank < 0) continue;
    const current = chosen.get(found.base);
    if (!current || rank < current.rank) chosen.set(found.base, { file: found.file, rank });
  }
  return new Map([...chosen].map(([base, { file }]) => [base, file]));
}

/**
 * Platform files for `bun --hot` and `bun run`, registered with `Bun.plugin()` in a preload.
 * Bun 1.4 calls a runtime plugin's `onResolve` only for the entry point, so this plugin works at
 * load time: each base file that has a platform file for the target re-exports that file. Builds
 * use `kgxPlatformBunPlugin`, which resolves imports directly.
 */
export function kgxPlatformBunRuntimePlugin(
  options: RuntimeOptions = {},
): KgxPlatformBunRuntimePlugin {
  const chosen = platformFilesFor(options.target ?? hostTarget(), options.directories ?? ['src']);
  return {
    name: 'kgx-platform-runtime',
    setup(build) {
      const { Transpiler } = bunRuntime();
      for (const [base, variant] of chosen) {
        const baseStem = base.replace(SOURCE_EXTENSION, '');
        build.onLoad({ filter: exactPath(base) }, () => {
          const scanned = new Transpiler({ loader: loaderOf(variant) }).scan(
            readFileSync(variant, 'utf8'),
          );
          for (const { path } of scanned.imports) {
            if (!path.startsWith('./') && !path.startsWith('../')) continue;
            if (resolve(dirname(variant), path).replace(SOURCE_EXTENSION, '') === baseStem) {
              throw new Error(selfImportMessage(variant, path));
            }
          }
          const from = JSON.stringify(variant);
          const lines = [`export * from ${from};`];
          if (scanned.exports.includes('default')) lines.push(`export { default } from ${from};`);
          return { contents: lines.join('\n'), loader: 'ts' };
        });
      }
    },
  };
}
