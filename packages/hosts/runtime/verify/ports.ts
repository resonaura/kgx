/* SPDX-License-Identifier: Apache-2.0. */
// Build VM code separately; only the host imports Skia/OpenGL and injects real backend objects.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createContext, Script } from 'node:vm';
import { NODE_CANVAS_BACKEND } from '@kgx/renderer-canvas/node';
import { NODE_IMAGE_SAMPLER } from '@kgx/renderer-native/node';

const directory = mkdtempSync(join(tmpdir(), 'kgx-ports-'));
let passed = false;
try {
  const output = join(directory, 'bundle.js');
  execFileSync(
    'bun',
    [
      'build',
      fileURLToPath(new URL('./ports/entry.ts', import.meta.url)),
      '--target',
      'browser',
      '--format',
      'iife',
      '--conditions',
      'kgx-vm',
      '--outfile',
      output,
    ],
    { timeout: 30_000, encoding: 'utf8' },
  );
  const sandbox = {
    navigator: Object.freeze({ userAgent: navigator.userAgent, platform: navigator.platform }),
    console,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    queueMicrotask,
    performance,
    process: undefined,
    Buffer: undefined,
    require: undefined,
    WebAssembly: undefined,
    TextEncoder: undefined,
    TextDecoder: undefined,
    fetch: undefined,
    URL: undefined,
  };
  const context = createContext(sandbox);
  new Script('globalThis.window = globalThis; globalThis.self = globalThis').runInContext(context);
  new Script(readFileSync(output, 'utf8'), { filename: output }).runInContext(context, {
    timeout: 5000,
  });
  const verify: unknown = Reflect.get(sandbox, 'KazumiGXVerifyPorts');
  if (typeof verify !== 'function') throw new Error('VM ports probe did not load');
  const hardware = process.argv.includes('--hardware');
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      verify(NODE_CANVAS_BACKEND, NODE_IMAGE_SAMPLER, hardware),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('VM ports probe timed out')), 15_000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
  passed = true;
  console.log(
    `PASS VM canvas pixels, image sampling, ANSI/Unicode terminal${hardware ? ' and hardware WebGL2 framebuffer' : ''}; no Node globals in bundle`,
  );
} finally {
  if (passed) rmSync(directory, { recursive: true, force: true });
  else console.error(`Ports bundle evidence retained at ${directory}`);
}
