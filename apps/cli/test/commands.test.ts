/* SPDX-License-Identifier: Apache-2.0. */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { run } from '../src/command.js';

let dir: string | undefined;
afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = undefined;
});

function sandbox(): string {
  dir = mkdtempSync(join(tmpdir(), 'kgx-cli-cmd-'));
  return dir;
}

async function kgx(args: readonly string[], cwd: string, userAgent?: string) {
  let stdout = '';
  const status = await run(args, {
    cwd,
    userAgent,
    readStdin: async () => '',
    output: (text) => {
      stdout += text;
    },
  });
  return { status, stdout };
}

const VER = ['--kgx-version', '1.2.3-alpha.4'] as const;

describe('kgx create --template cross and kgx platform add', () => {
  it('creates a cross workspace with scoped package names and one shared kgx.json', async () => {
    const cwd = sandbox();
    const { status } = await kgx(
      ['create', 'app', '-t', 'cross', '--name', '@me/notes', ...VER],
      cwd,
    );
    expect(status).toBe(0);
    const root = join(cwd, 'app');
    expect(existsSync(join(root, 'kgx.json'))).toBe(true);
    expect(existsSync(join(root, 'app/src/app.tsx'))).toBe(true);
    expect(existsSync(join(root, 'web/vite.config.ts'))).toBe(true);
    expect(existsSync(join(root, 'desktop/scripts/build.ts'))).toBe(true);
    expect(existsSync(join(root, 'mobile/metro.config.js'))).toBe(true);
    expect(readFileSync(join(root, 'web/src/main.tsx'), 'utf8')).toContain("from '@me/notes-app'");
    expect(readFileSync(join(root, 'desktop/src/main.tsx'), 'utf8')).toContain(
      "from '../../kgx.json'",
    );
    expect(readFileSync(join(root, 'mobile/app.config.ts'), 'utf8')).toContain(
      "from '../kgx.json'",
    );
  });

  it('converts a single-target web project to cross on platform add desktop, then adds mobile', async () => {
    const cwd = sandbox();
    await kgx(['create', 'my-app', '-t', 'web', ...VER], cwd);
    const root = join(cwd, 'my-app');
    // User edits src/app.tsx — conversion must preserve it byte for byte.
    const customApp = `${readFileSync(join(root, 'src/app.tsx'), 'utf8')}\n// user-owned line\n`;
    writeFileSync(join(root, 'src/app.tsx'), customApp);

    // --dry-run does not touch disk.
    const dry = await kgx(['platform', 'add', 'desktop', '--dry-run'], root);
    expect(dry.stdout).toContain('src/app.tsx -> app/src/app.tsx');
    expect(existsSync(join(root, 'desktop'))).toBe(false);

    // Real conversion.
    const addedDesktop = await kgx(['platform', 'add', 'desktop'], root);
    expect(addedDesktop.status).toBe(0);
    expect(readFileSync(join(root, 'app/src/app.tsx'), 'utf8')).toBe(customApp);
    expect(existsSync(join(root, 'src'))).toBe(false);
    expect(readFileSync(join(root, 'web/src/main.tsx'), 'utf8')).toContain("from 'my-app-app'");
    expect(readFileSync(join(root, 'web/vite.config.ts'), 'utf8')).toContain("project: '..'");
    expect(readFileSync(join(root, 'desktop/package.json'), 'utf8')).toContain('1.2.3-alpha.4');
    expect(readFileSync(join(root, 'pnpm-workspace.yaml'), 'utf8')).toContain('koffi: true');

    // Adding a third platform into the existing cross workspace.
    const addedMobile = await kgx(['platform', 'add', 'mobile'], root);
    expect(addedMobile.status).toBe(0);
    expect(existsSync(join(root, 'mobile/metro.config.js'))).toBe(true);
    const rootPkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
      scripts: Record<string, string>;
    };
    expect(rootPkg.scripts['dev:mobile']).toBe('pnpm --filter my-app-mobile dev');
    expect(rootPkg.scripts.build).toContain('build:mobile');
    expect(readFileSync(join(root, 'pnpm-workspace.yaml'), 'utf8')).toContain('  - mobile');

    // Refuses duplicate target.
    await expect(kgx(['platform', 'add', 'mobile'], root)).rejects.toThrow('already exists');
  });

  it('converts an empty project when adding web and refuses duplicate single target', async () => {
    const cwd = sandbox();
    await kgx(['create', 'bare', '-t', 'empty', ...VER], cwd);
    const root = join(cwd, 'bare');
    await kgx(['platform', 'add', 'web'], root);
    expect(existsSync(join(root, 'app/src/app.tsx'))).toBe(true);
    expect(existsSync(join(root, 'web/index.html'))).toBe(true);

    await kgx(['create', 'just-web', '-t', 'web', ...VER], cwd);
    await expect(kgx(['platform', 'add', 'web'], join(cwd, 'just-web'))).rejects.toThrow(
      'already targets "web"',
    );
  });
});

describe('kgx init', () => {
  it('adds KGX to an existing React project without clobbering .npmrc or kgx.json', async () => {
    const cwd = sandbox();
    const proj = join(cwd, 'existing');
    mkdirSync(proj, { recursive: true });
    writeFileSync(
      join(proj, 'package.json'),
      JSON.stringify({ name: 'existing-app', dependencies: { react: '^19.3.0' } }, null, 2),
    );
    writeFileSync(join(proj, '.npmrc'), 'save-exact=true\n');
    writeFileSync(join(proj, 'pnpm-lock.yaml'), 'lockfileVersion: 9.0\n');

    const dry = await kgx(['init', '--theme', 'aero', '--dry-run', ...VER], proj);
    expect(dry.stdout).toContain('Would initialize KazumiGX 1.2.3-alpha.4 (pnpm, theme aero)');
    expect(existsSync(join(proj, 'kgx.json'))).toBe(false);

    const res = await kgx(['init', '--theme', 'aero', ...VER], proj);
    expect(res.status).toBe(0);
    expect(res.stdout).toContain("import { aero } from '@kgx/theme-aero'");
    expect(res.stdout).toContain('<KgxUiProvider design={aero}>');
    expect(readFileSync(join(proj, '.npmrc'), 'utf8')).toBe(
      'save-exact=true\n@kgx:registry=https://npm.rsnra.com/\n',
    );
    const pkg = JSON.parse(readFileSync(join(proj, 'package.json'), 'utf8')) as {
      dependencies: Record<string, string>;
      devDependencies: Record<string, string>;
    };
    expect(pkg.dependencies['@kgx/ui']).toBe('1.2.3-alpha.4');
    expect(pkg.dependencies['@kgx/theme-aero']).toBe('1.2.3-alpha.4');
    expect(pkg.devDependencies['@kgx/identity']).toBe('1.2.3-alpha.4');
    expect(existsSync(join(proj, 'pnpm-workspace.yaml'))).toBe(true);
    expect(JSON.parse(readFileSync(join(proj, 'kgx.json'), 'utf8'))).toMatchObject({
      name: 'Existing App',
      id: 'com.example.existing-app',
    });
  });
});

describe('kgx add', () => {
  it('adds theme, charts, terminal, haptics and touchbar to the right packages', async () => {
    const cwd = sandbox();
    await kgx(['create', 'suite', '-t', 'cross', ...VER], cwd);
    const root = join(cwd, 'suite');

    const theme = await kgx(['add', 'theme', 'metro'], root);
    expect(theme.stdout).toContain("import { metro } from '@kgx/theme-metro'");
    const charts = await kgx(['add', 'charts'], root);
    expect(charts.stdout).toContain("import { StatGraphCard } from '@kgx/charts'");
    const term = await kgx(['add', 'terminal'], root);
    expect(term.stdout).toContain("import { KgxXtermTerminal } from '@kgx/terminal'");
    const haptics = await kgx(['add', 'haptics'], root);
    expect(haptics.stdout).toContain("import { HapticController } from '@kgx/haptics'");
    const tb = await kgx(['add', 'touchbar'], root);
    expect(tb.stdout).toContain("import { TouchBarController } from '@kgx/touchbar'");

    const appPkg = JSON.parse(readFileSync(join(root, 'app/package.json'), 'utf8')) as {
      dependencies: Record<string, string>;
    };
    expect(appPkg.dependencies['@kgx/theme-metro']).toBe('1.2.3-alpha.4');
    expect(appPkg.dependencies['@kgx/charts']).toBe('1.2.3-alpha.4');
    expect(appPkg.dependencies['@kgx/terminal']).toBe('1.2.3-alpha.4');
    expect(appPkg.dependencies['@kgx/haptics']).toBe('1.2.3-alpha.4');
    expect(appPkg.dependencies['@kgx/touchbar']).toBeUndefined();

    const desktopPkg = JSON.parse(readFileSync(join(root, 'desktop/package.json'), 'utf8')) as {
      dependencies: Record<string, string>;
    };
    expect(desktopPkg.dependencies['@kgx/touchbar']).toBe('1.2.3-alpha.4');
  });

  it('adds retro as an isolated legacy/ target, never touching modern bundles', async () => {
    const cwd = sandbox();
    await kgx(['create', 'modern', '-t', 'cross', ...VER], cwd);
    const root = join(cwd, 'modern');

    const dry = await kgx(['add', 'retro', '--dry-run'], root);
    expect(dry.stdout).toContain('+ legacy/package.json');
    expect(existsSync(join(root, 'legacy'))).toBe(false);

    const res = await kgx(['add', 'retro'], root);
    expect(res.status).toBe(0);
    expect(existsSync(join(root, 'legacy/scripts/build.ts'))).toBe(true);
    const legacyPkg = JSON.parse(readFileSync(join(root, 'legacy/package.json'), 'utf8')) as {
      dependencies: Record<string, string>;
    };
    expect(legacyPkg.dependencies['@kgx/theme-classic']).toBe('1.2.3-alpha.4');
    expect(legacyPkg.dependencies['@kgx/theme-luna']).toBe('1.2.3-alpha.4');

    // Modern bundles stay completely clean of retro/legacy packages.
    for (const modern of [
      'app/package.json',
      'web/package.json',
      'desktop/package.json',
      'mobile/package.json',
    ]) {
      const text = readFileSync(join(root, modern), 'utf8');
      expect(text).not.toContain('theme-classic');
      expect(text).not.toContain('theme-luna');
    }
    expect(readFileSync(join(root, 'pnpm-workspace.yaml'), 'utf8')).toContain('  - legacy');
    await expect(kgx(['add', 'retro'], root)).rejects.toThrow('Refusing to overwrite');
  });
});
