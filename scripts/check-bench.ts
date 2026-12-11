/* SPDX-License-Identifier: GPL-3.0-or-later. */

import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const cargo = resolve(root, 'scripts/cargo.ts');
// Dev dependencies legitimately enable test support. Benchmark consumers must not.
for (const crate of ['kgx', 'kgx_platform']) {
  for (const feature of ['bench-support', 'bench']) {
    const tree = execFileSync(
      process.execPath,
      [
        cargo,
        `crates/engine/runtime/crates/${crate}`,
        'tree',
        '--locked',
        '--no-default-features',
        '--features',
        feature,
        '--edges',
        'normal,build',
        '--format',
        '{p} features=[{f}]',
      ],
      { cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 },
    );
    const forbidden = tree.split('\n').filter((line) => {
      const features = /features=\[([^\]]*)\]/.exec(line)?.[1]?.split(',');
      return features?.includes('test-support');
    });
    if (forbidden.length > 0) {
      throw new Error(`${crate}/${feature} enables test-support:\n${forbidden.join('\n')}`);
    }
    console.log(`${crate}/${feature}: normal/build graph has no test-support features`);
  }
}
