/* SPDX-License-Identifier: Apache-2.0. */
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

let app: string;

beforeEach(() => {
  // Outside the workspace, so `@napi-rs/canvas` does not resolve, as in an app without the peer.
  app = mkdtempSync(join(tmpdir(), 'kgx-image-peer-'));
  cpSync(join(import.meta.dirname, '../src/image'), app, { recursive: true });
  writeFileSync(
    join(app, 'main.ts'),
    `import { sampleImage } from './backend.js';
import './node.js';
sampleImage('x').catch((error) => console.log(error.message));
`,
  );
});

afterEach(() => rmSync(app, { recursive: true, force: true }));

describe('image sampling without the optional Skia peer', () => {
  it('still bundles with Bun and rejects only when an image is sampled', () => {
    // pnpm's bin shims point NODE_PATH at the workspace's packages, which would supply the peer.
    const env = { ...process.env, NODE_PATH: '' };
    const run = (...args: string[]) =>
      execFileSync('bun', args, { cwd: app, encoding: 'utf8', env });
    run('build', 'main.ts', '--target=bun', '--outdir=out');
    expect(run('--no-install', 'out/main.js')).toContain(
      'needs the optional peer dependency @napi-rs/canvas',
    );
  });
});
