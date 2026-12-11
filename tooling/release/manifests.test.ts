/* SPDX-License-Identifier: GPL-3.0-or-later. Copyright © 2026 Andrii Vynohradov. */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { packageDirs, publishedExports } from './manifests.ts';

type ExportMap = Parameters<typeof publishedExports>[0];

interface Manifest {
  readonly name: string;
  readonly private?: boolean;
  readonly exports?: ExportMap;
  readonly publishConfig?: { readonly exports?: ExportMap };
}

const manifests = packageDirs().map(
  (dir) => JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as Manifest,
);
const targets = (exports: ExportMap) =>
  Object.values(exports).flatMap((entry) =>
    typeof entry === 'string' ? [entry] : Object.values(entry),
  );

describe('published exports', () => {
  it('send every condition, React Native included, to built code', () => {
    const published = publishedExports({
      '.': {
        types: './src/index.ts',
        'react-native': './src/index.ts',
        development: './src/index.ts',
        default: './dist/index.js',
      },
      './motion': './src/motion.tsx',
    });
    expect(published).toEqual({
      '.': { types: './dist/index.d.ts', default: './dist/index.js' },
      './motion': './dist/motion.js',
    });
  });

  it('match the generator in every checked-in manifest and never point into src', () => {
    const published = manifests.filter((manifest) => manifest.publishConfig?.exports);
    expect(published.length).toBeGreaterThan(20);
    for (const manifest of published) {
      const exports = manifest.publishConfig?.exports ?? {};
      expect(targets(exports).filter((target) => target.startsWith('./src/'))).toEqual([]);
      expect({ name: manifest.name, exports }).toEqual({
        name: manifest.name,
        exports: publishedExports(manifest.exports ?? {}),
      });
    }
  });
});
