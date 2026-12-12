/* SPDX-License-Identifier: Apache-2.0. */
import { spawn } from 'node:child_process';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const directory = await mkdtemp(join(tmpdir(), 'kgx-mobile-bundles-'));
console.log(`Artifacts: ${directory}`);
for (const platform of ['ios', 'android'])
  for (const dev of ['false', 'true']) {
    const child = spawn(
      'pnpm',
      [
        'exec',
        'expo',
        'export:embed',
        '--entry-file',
        'verify/mobile.ts',
        '--platform',
        platform,
        '--bundle-output',
        join(directory, `${platform}-${dev === 'true' ? 'dev' : 'production'}.js`),
        '--dev',
        dev,
        '--minify',
        'false',
        '--max-workers',
        '2',
      ],
      { cwd: join(import.meta.dirname, '..'), stdio: 'inherit' },
    );
    const code = await new Promise<number>((resolve, reject) => {
      child.once('error', reject);
      child.once('exit', (code) => resolve(code ?? 1));
    });
    if (code !== 0) throw new Error(`Expo ${platform} bundle failed with code ${code}.`);
  }
