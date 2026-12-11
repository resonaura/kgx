/* SPDX-License-Identifier: Apache-2.0. */
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { run } from '../src/command.js';

const typescript = dirname(createRequire(import.meta.url).resolve('typescript/package.json'));
let dir: string | undefined;
afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = undefined;
});

function project(files: Readonly<Record<string, string>>): string {
  dir = mkdtempSync(join(tmpdir(), 'kgx-cli-check-'));
  mkdirSync(join(dir, 'node_modules'));
  symlinkSync(typescript, join(dir, 'node_modules', 'typescript'), 'junction');
  writeFileSync(join(dir, 'package.json'), '{ "type": "module" }\n');
  const compilerOptions = {
    strict: true,
    noEmit: true,
    module: 'ESNext',
    moduleResolution: 'Bundler',
    types: [],
  };
  writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify({ compilerOptions, include: ['app'] }));
  mkdirSync(join(dir, 'app'));
  for (const [file, text] of Object.entries(files)) writeFileSync(join(dir, 'app', file), text);
  return dir;
}

async function kgx(args: readonly string[], cwd: string) {
  let stdout = '';
  const status = await run(args, {
    cwd,
    userAgent: undefined,
    input: () => '',
    output: (text) => {
      stdout += text;
    },
    diagnostics: () => undefined,
  });
  return { status, stdout };
}

const base = {
  'tray.ts':
    'export const supported = false;\nexport function show(title: string): void {\n  void title;\n}\n',
};

describe('kgx check', () => {
  it('passes a platform file that satisfies its base', async () => {
    const cwd = project({
      ...base,
      'tray.macos.ts':
        'export const supported = true;\nexport const show = (title: string) => void title;\n',
    });
    const { status, stdout } = await kgx(['check'], cwd);
    expect(stdout).toBe('1 platform files, 1 with a base file.\nconformance: ok\nmacos: ok\n');
    expect(status).toBe(0);
  }, 60_000);

  it('fails and names what a platform file lacks', async () => {
    const cwd = project({ ...base, 'tray.windows.legacy.ts': 'export const supported = true;\n' });
    const { status, stdout } = await kgx(['check', '--target', 'windows/legacy'], cwd);
    expect(status).toBe(1);
    expect(stdout).toContain('conformance: 1 error');
    expect(stdout).toMatch(
      /app.tray\.windows\.legacy\.ts: does not satisfy app.tray\.ts: Property 'show' is missing/,
    );
    expect(stdout).toContain('windows/legacy: ok');
  }, 60_000);

  it('reports nothing to do and rejects unknown targets', async () => {
    const cwd = project(base);
    expect(await kgx(['check'], cwd)).toEqual({
      status: 0,
      stdout: 'No platform files to check.\n',
    });
    await expect(kgx(['check', '--target', 'beos'], cwd)).rejects.toThrow(/Unknown OS "beos"/);
  });
});
