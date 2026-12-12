/* SPDX-License-Identifier: Apache-2.0. */
import { spawn, spawnSync } from 'node:child_process';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const web = process.argv[2] === 'web';
const directory = await mkdtemp(join(tmpdir(), web ? 'kgx-web-app-' : 'kgx-electron-app-'));
const entries = web
  ? ([
      ['web.ts', 'node', 'cjs', 'main.cjs'],
      ['page.ts', 'browser', 'iife', 'renderer.js'],
      ['scope.ts', 'browser', 'iife', 'scope.js'],
    ] as const)
  : ([
      ['main.ts', 'node', 'cjs', 'main.cjs'],
      ['preload.ts', 'node', 'cjs', 'preload.cjs'],
      ['renderer.ts', 'browser', 'iife', 'renderer.js'],
    ] as const);
for (const [entry, target, format, output] of entries) {
  const result = spawnSync(
    'bun',
    [
      'build',
      join(import.meta.dirname, entry),
      `--target=${target}`,
      `--format=${format}`,
      '--external=electron',
      `--outfile=${join(directory, output)}`,
    ],
    { stdio: 'inherit' },
  );
  if (result.status !== 0) throw new Error(`Building ${entry} failed.`);
}
await writeFile(
  join(directory, 'index.html'),
  `<!doctype html><html><head>
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'">
<title>KazumiGX app conformance</title></head><body>Running…<script src="renderer.js"></script></body></html>`,
);
await writeFile(join(directory, 'intruder.html'), '<!doctype html><title>Sender check</title>');
const require = createRequire(import.meta.url);
const electron: unknown = require('electron');
if (typeof electron !== 'string') throw new Error('Run the check under Node, not Electron.');
console.log(`Artifacts: ${directory}`);
// The deep link the app is launched with: the renderer must receive it (cold start).
const child = spawn(electron, [join(directory, 'main.cjs'), directory, 'kgx-conformance://probe'], {
  stdio: 'inherit',
});
const code = await new Promise<number>((resolve, reject) => {
  child.once('error', reject);
  child.once('exit', (code) => resolve(code ?? 1));
});
process.exitCode = code;
