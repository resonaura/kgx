/* SPDX-License-Identifier: Apache-2.0. */
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { create } from '../src/commands/create.js';
import { TEMPLATES, appId, appTitle, planTemplate } from '../src/scaffold/template.js';

let dir: string | undefined;
afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = undefined;
});

function sandbox(): string {
  dir = mkdtempSync(join(tmpdir(), 'kgx-create-'));
  return dir;
}

function kgx(args: string[], cwd: string, userAgent?: string) {
  let stdout = '';
  const status = create(args, { cwd, userAgent, output: (text) => (stdout += text) });
  return { status, stdout };
}

const VERSION = ['--kgx-version', '1.2.3-alpha.4'];

describe('kgx create', () => {
  it('writes the web template with every placeholder filled and KGX pinned', () => {
    const cwd = sandbox();
    const { status, stdout } = kgx(['my-app', ...VERSION], cwd, 'pnpm/11.22.0 node/v26');
    expect(status).toBe(0);
    expect(stdout).toContain('Created my-app (web, KazumiGX 1.2.3-alpha.4) in my-app.');
    expect(stdout).toContain('  cd my-app\n  pnpm install\n  pnpm dev\n');

    const files = planTemplate('web', { name: 'my-app', kgxVersion: '1.2.3-alpha.4' });
    expect(files.map(({ path }) => path)).toEqual([
      '.gitignore',
      '.npmrc',
      'README.md',
      'assets/icon.icns',
      'assets/icon.ico',
      'assets/icon.png',
      'index.html',
      'kgx.json',
      'package.json',
      'pnpm-workspace.yaml',
      'src/app.tsx',
      'src/main.tsx',
      'tsconfig.json',
      'vite.config.ts',
    ]);
    // Any form of a placeholder, including one a formatter mangled (`**KGX_NAME**`).
    for (const { path } of files) {
      expect(readFileSync(join(cwd, 'my-app', path), 'utf8'), path).not.toMatch(
        /(__|\*\*)KGX_[A-Z]+(__|\*\*)/,
      );
    }
    expect(readFileSync(join(cwd, 'my-app/README.md'), 'utf8')).toMatch(/^# My App\n/);
    const manifest = JSON.parse(readFileSync(join(cwd, 'my-app/package.json'), 'utf8')) as {
      name: string;
      dependencies: Record<string, string>;
    };
    expect(manifest.name).toBe('my-app');
    const kgxDeps = Object.entries(manifest.dependencies).filter(([name]) =>
      name.startsWith('@kgx/'),
    );
    expect(kgxDeps.length).toBeGreaterThan(0);
    expect(kgxDeps.every(([, version]) => version === '1.2.3-alpha.4')).toBe(true);
    expect(readFileSync(join(cwd, 'my-app/.npmrc'), 'utf8')).toBe(
      '@kgx:registry=https://npm.rsnra.com/\n',
    );
  });

  it('names the app from the package and copies the KazumiGX icons byte for byte', () => {
    expect(appTitle('@me/notes_and-sketches')).toBe('Notes And Sketches');
    expect(appId('@me/Notes & Sketches')).toBe('com.example.notes-sketches');
    const cwd = sandbox();
    expect(kgx(['out', '--name', '@me/my-app', ...VERSION], cwd).status).toBe(0);
    const identity = JSON.parse(readFileSync(join(cwd, 'out/kgx.json'), 'utf8')) as Record<
      string,
      unknown
    >;
    expect(identity).toMatchObject({ name: 'My App', id: 'com.example.my-app' });
    const brand = new URL('../../../assets/brand/', import.meta.url);
    for (const ext of ['png', 'ico', 'icns']) {
      expect(readFileSync(join(cwd, `out/assets/icon.${ext}`))).toEqual(
        readFileSync(new URL(`kgx.${ext}`, brand)),
      );
    }
  });

  it('gives every template a manifest, the shared app and its start script', () => {
    for (const template of Object.keys(TEMPLATES) as (keyof typeof TEMPLATES)[]) {
      const files = planTemplate(template, { name: 'x', kgxVersion: '1.0.0' });
      for (const { path, contents } of files) {
        if (typeof contents === 'string') {
          expect(contents, `${template}/${path}`).not.toMatch(/(__|\*\*)KGX_[A-Z]+(__|\*\*)/);
        }
      }
      const manifest = files.find(({ path }) => path === 'package.json');
      expect(manifest, template).toBeDefined();
      const text = typeof manifest?.contents === 'string' ? manifest.contents : '{}';
      const scripts = (JSON.parse(text) as { scripts?: object }).scripts;
      expect(Object.keys(scripts ?? {}), template).toContain(TEMPLATES[template].start);
      expect(
        files.some(({ path }) => path === 'src/app.tsx' || path === 'app/src/app.tsx'),
        template,
      ).toBe(true);
    }
  });

  it('lists the files on --dry-run and writes nothing', () => {
    const cwd = sandbox();
    const { status, stdout } = kgx(['app', '--template', 'empty', '--dry-run', ...VERSION], cwd);
    expect(status).toBe(0);
    expect(stdout).toContain('Would create app (empty, KazumiGX 1.2.3-alpha.4) in app:');
    expect(stdout).toContain('  src/app.tsx\n');
    expect(readdirSync(cwd)).toEqual([]);
  });

  it('needs --force for a non-empty directory and never overwrites a file', () => {
    const cwd = sandbox();
    mkdirSync(join(cwd, 'app'));
    writeFileSync(join(cwd, 'app/notes.txt'), 'mine');
    expect(() => kgx(['app', ...VERSION], cwd)).toThrow('app is not empty; pass --force');

    expect(kgx(['app', '--force', ...VERSION], cwd).status).toBe(0);
    expect(readFileSync(join(cwd, 'app/notes.txt'), 'utf8')).toBe('mine');

    writeFileSync(join(cwd, 'app/vite.config.ts'), 'mine');
    rmSync(join(cwd, 'app/README.md'));
    expect(() => kgx(['app', '--force', ...VERSION], cwd)).toThrow(
      /Refusing to overwrite: .*package\.json.*vite\.config\.ts/,
    );
    // Refused before writing anything: the deleted README stays deleted.
    expect(readdirSync(join(cwd, 'app'))).not.toContain('README.md');
    expect(readFileSync(join(cwd, 'app/vite.config.ts'), 'utf8')).toBe('mine');
  });

  it('rejects unknown templates, invalid package names and an unreleased version', () => {
    const cwd = sandbox();
    expect(() => kgx(['app', '--template', 'qt', ...VERSION], cwd)).toThrow(
      'Unknown template "qt". Choose one of: web, desktop, mobile, cross, empty.',
    );
    expect(() => kgx(['My App', ...VERSION], cwd)).toThrow('"My App" is not a valid package name');
    expect(kgx(['My App', '--name', 'my-app', '--dry-run', ...VERSION], cwd).status).toBe(0);
    expect(() => kgx(['app', '--kgx-version', '0.0.0'], cwd)).toThrow('unreleased build');
    expect(readdirSync(cwd)).toEqual([]);
  });

  it('suggests the package manager that started it', () => {
    const cwd = sandbox();
    expect(kgx(['a', ...VERSION], cwd).stdout).toContain('  npm install\n  npm run dev\n');
    expect(kgx(['b', '-t', 'empty', ...VERSION], cwd, 'bun/1.3').stdout).toContain(
      '  bun install\n  bun typecheck\n',
    );
  });
});
