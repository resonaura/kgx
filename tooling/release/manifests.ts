/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 *
 * Makes the TypeScript packages publishable to the private registry without changing how the
 * workspace resolves them. `exports` keeps pointing at `src` for development; `publishConfig`
 * carries the published shape (types and code from `dist`), which pnpm swaps in when it packs.
 * React Native resolves `default` too: the sources use NodeNext `.js` specifiers, which a stock
 * Metro cannot map back to `.ts`. The engine packages (`@kgx/native`, `@kgx/react`) publish from CI
 * with every platform binary and are not touched here.
 *
 *   node tooling/release/manifests.ts <version>   # e.g. 0.1.0-alpha.0
 *   node tooling/release/manifests.ts --check     # fail when a manifest is not publishable
 */

import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

export const REGISTRY = 'https://npm.rsnra.com/';
const ROOT = new URL('../../', import.meta.url).pathname;
/** Themes being removed (K6.1): never published. */
const EXCLUDED = new Set(['@kgx/theme-shadcn', '@kgx/theme-heroui']);

interface Conditions {
  [condition: string]: string | Conditions;
}
type ExportMap = Record<string, string | Conditions>;

interface Manifest {
  name: string;
  version: string;
  private?: boolean;
  files?: string[];
  exports?: ExportMap;
  publishConfig?: Record<string, unknown>;
  [key: string]: unknown;
}

/** `./src/a/b.tsx` → `./dist/a/b.<ext>`. */
function toDist(path: string, ext: 'js' | 'd.ts'): string {
  return path.replace(/^\.\/src\//, './dist/').replace(/\.(tsx?|mts)$/, `.${ext}`);
}

function publishedTarget(entry: string | Conditions): string | Conditions {
  if (typeof entry === 'string') return entry.startsWith('./src/') ? toDist(entry, 'js') : entry;
  const source =
    typeof entry.types === 'string'
      ? entry.types
      : typeof entry.development === 'string'
        ? entry.development
        : undefined;
  const next: Conditions = {};
  if (source && !('types' in entry)) next.types = toDist(source, 'd.ts');
  // Conditional exports are ordered: kgx-vm must precede the ordinary types/default branches.
  for (const [condition, target] of Object.entries(entry)) {
    if (condition === 'development' || condition === 'react-native') continue;
    next[condition] =
      condition === 'types' && typeof target === 'string'
        ? toDist(target, 'd.ts')
        : publishedTarget(target);
  }
  if (source && !('default' in next)) next.default = toDist(source, 'js');
  return next;
}

export function publishedExports(exports: ExportMap): ExportMap {
  return Object.fromEntries(
    Object.entries(exports).map(([key, target]) => [key, publishedTarget(target)]),
  );
}

/** Apps published beside the packages: the `kgx` command. */
const PUBLISHED_APPS = ['apps/cli'];

export function packageDirs(): string[] {
  const groups = join(ROOT, 'packages');
  return [
    ...readdirSync(groups).flatMap((group) =>
      readdirSync(join(groups, group))
        .map((name) => join(groups, group, name))
        .filter((dir) => existsSync(join(dir, 'package.json'))),
    ),
    ...PUBLISHED_APPS.map((dir) => join(ROOT, dir)),
  ];
}

function prepare(manifest: Manifest, version: string): Manifest {
  const files = new Set(manifest.files ?? []);
  files.add('dist');
  files.add('src');
  const { private: _private, ...rest } = manifest;
  return {
    ...rest,
    version,
    files: [...files],
    publishConfig: {
      registry: REGISTRY,
      access: 'public',
      ...(manifest.exports ? { exports: publishedExports(manifest.exports) } : {}),
    },
  };
}

function main(argv: readonly string[]): number {
  const [arg] = argv;
  if (!arg) {
    console.error('usage: manifests.ts <version> | --check');
    return 2;
  }
  let failures = 0;
  for (const dir of packageDirs()) {
    const file = join(dir, 'package.json');
    const manifest = JSON.parse(readFileSync(file, 'utf8')) as Manifest;
    if (EXCLUDED.has(manifest.name)) continue;
    if (arg === '--check') {
      if (manifest.private || manifest.publishConfig?.registry !== REGISTRY) {
        console.error(`${manifest.name}: not publishable (${dir})`);
        failures += 1;
      }
      continue;
    }
    writeFileSync(file, `${JSON.stringify(prepare(manifest, arg), null, 2)}\n`);
    console.log(`${manifest.name}@${arg}`);
  }
  return failures === 0 ? 0 : 1;
}

if (import.meta.url === `file://${process.argv[1]}`) process.exit(main(process.argv.slice(2)));
