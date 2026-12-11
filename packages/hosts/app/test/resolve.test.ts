/* SPDX-License-Identifier: Apache-2.0. */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { kgxPlatformBunPlugin } from '../src/resolve/bun.js';
import { findPlatformFiles, resolvePlatformFile } from '../src/resolve/files.js';
import { withKgxPlatform } from '../src/resolve/metro.js';
import { platformFilesFor } from '../src/resolve/runtime.js';
import { kgxPlatform } from '../src/resolve/vite.js';

const bunEntry = fileURLToPath(new URL('../src/resolve/bun.ts', import.meta.url));
let dir: string;

beforeAll(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), 'kgx-app-')));
  const files: Record<string, string> = {
    'main.ts': "import { name } from './camera';\nconsole.log(`camera=${name}`);\n",
    'camera.ts': "export const name = 'base';\n",
    'camera.macos.ts': "export const name = 'macos';\n",
    'camera.web.ts': "export const name = 'web';\n",
    // Shared code lives in a module of its own, which every variant may import.
    'lens.ts': "export const lens = 'shared';\n",
    'camera.windows.ts': "import { lens } from './lens';\nexport const name = `${lens}+windows`;\n",
    'camera.windows.legacy.tsx': "export const name = 'windows-legacy';\n",
    'camera.linux.ts': "import { name as base } from './camera';\nexport const name = base;\n",
    'menu.macos.electron.ts': "export const menu = 'mac';\n",
    'widget/index.ts': "export const widget = 'base';\n",
    'widget/index.macos.ts': "export const widget = 'macos';\n",
  };
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), text);
  }
});

afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('resolvePlatformFile', () => {
  const main = () => join(dir, 'main.ts');

  it('picks the most specific file and leaves the base to the bundler', () => {
    expect(resolvePlatformFile('./camera', main(), { os: 'macos' })).toBe(
      join(dir, 'camera.macos.ts'),
    );
    expect(resolvePlatformFile('./camera', main(), { os: 'windows', engine: 'legacy' })).toBe(
      join(dir, 'camera.windows.legacy.tsx'),
    );
    expect(resolvePlatformFile('./camera', main(), { os: 'windows', engine: 'electron' })).toBe(
      join(dir, 'camera.windows.ts'),
    );
    expect(resolvePlatformFile('./camera', main(), { os: 'android' })).toBeUndefined();
  });

  it('reads .js as any source extension and ignores bare and explicit imports', () => {
    expect(resolvePlatformFile('./camera.js', main(), { os: 'web' })).toBe(
      join(dir, 'camera.web.ts'),
    );
    expect(resolvePlatformFile('react', main(), { os: 'web' })).toBeUndefined();
    expect(resolvePlatformFile('./camera.macos', main(), { os: 'macos' })).toBeUndefined();
  });

  it('looks inside a folder imported by name, after the files beside it', () => {
    expect(resolvePlatformFile('./widget', main(), { os: 'macos' })).toBe(
      join(dir, 'widget', 'index.macos.ts'),
    );
    expect(resolvePlatformFile('./widget', main(), { os: 'windows' })).toBeUndefined();
    writeFileSync(join(dir, 'widget.ts'), "export const widget = 'file';\n");
    try {
      expect(resolvePlatformFile('./widget', main(), { os: 'macos' })).toBeUndefined();
    } finally {
      rmSync(join(dir, 'widget.ts'));
    }
  });

  it('leaves imports of data and binary files alone', () => {
    writeFileSync(join(dir, 'kgx.json'), '{}');
    writeFileSync(join(dir, 'addon.node'), '');
    try {
      expect(resolvePlatformFile('./kgx.json', main(), { os: 'macos' })).toBeUndefined();
      expect(resolvePlatformFile('./addon.node', main(), { os: 'macos' })).toBeUndefined();
      expect(resolvePlatformFile('./missing/deeper', main(), { os: 'macos' })).toBeUndefined();
    } finally {
      rmSync(join(dir, 'kgx.json'));
      rmSync(join(dir, 'addon.node'));
    }
  });

  it('rejects a platform file that imports its own base', () => {
    expect(() =>
      resolvePlatformFile('./camera', join(dir, 'camera.linux.ts'), { os: 'linux' }),
    ).toThrow(/imports "\.\/camera", which resolves to itself.*module of its own/);
  });
});

describe('findPlatformFiles', () => {
  it('reads the longest suffix and finds each base', () => {
    const found = findPlatformFiles([dir]).map(({ file, suffix, base }) => [
      file.slice(dir.length + 1),
      suffix,
      base?.slice(dir.length + 1),
    ]);
    expect(found).toEqual([
      ['camera.linux.ts', '.linux', 'camera.ts'],
      ['camera.macos.ts', '.macos', 'camera.ts'],
      ['camera.web.ts', '.web', 'camera.ts'],
      ['camera.windows.legacy.tsx', '.windows.legacy', 'camera.ts'],
      ['camera.windows.ts', '.windows', 'camera.ts'],
      ['menu.macos.electron.ts', '.macos.electron', undefined],
      [join('widget', 'index.macos.ts'), '.macos', join('widget', 'index.ts')],
    ]);
  });

  it('chooses one platform file per base for the runtime plugin', () => {
    const chosen = platformFilesFor({ os: 'windows', engine: 'legacy' }, [dir]);
    expect([...chosen]).toEqual([[join(dir, 'camera.ts'), join(dir, 'camera.windows.legacy.tsx')]]);
    expect(platformFilesFor({ os: 'android' }, [dir]).size).toBe(0);
  });
});

describe('bundler plugins', () => {
  it('builds the web variant with Vite', async () => {
    const output = await build({
      configFile: false,
      root: dir,
      logLevel: 'silent',
      plugins: [kgxPlatform()],
      build: {
        write: false,
        lib: { entry: join(dir, 'main.ts'), formats: ['es'], fileName: 'main' },
      },
    });
    const code = JSON.stringify(output);
    expect(code).toMatch(/\\?["']web\\?["']/);
    expect(code).not.toMatch(/\\?["']macos\\?["']/);
  });

  it('adds the export conditions ahead of Vite defaults', () => {
    const plugin = kgxPlatform({ os: 'web' });
    const config =
      typeof plugin.config === 'function'
        ? plugin.config.call({} as never, {}, {} as never)
        : undefined;
    expect(config).toMatchObject({
      resolve: { conditions: expect.arrayContaining(['kgx-web', 'module']) },
    });
  });

  it('adds the export conditions per Metro platform and keeps existing ones', () => {
    const config = withKgxPlatform({
      resolver: { unstable_conditionsByPlatform: { ios: ['custom'] } },
      extra: 1,
    });
    expect(config.extra).toBe(1);
    expect(config.resolver.unstable_conditionsByPlatform).toEqual({
      ios: ['kgx-ios', 'custom'],
      android: ['kgx-android'],
      web: ['kgx-web'],
    });
  });

  it('hands the Bun plugin its resolution', () => {
    let callback:
      ((args: { path: string; importer: string }) => { path: string } | undefined) | undefined;
    kgxPlatformBunPlugin({ os: 'macos', engine: 'native' }).setup({
      onResolve: (_constraints, handler) => {
        callback = handler;
      },
    });
    expect(callback?.({ path: './camera', importer: join(dir, 'main.ts') })).toEqual({
      path: join(dir, 'camera.macos.ts'),
    });
    expect(callback?.({ path: './lens', importer: join(dir, 'main.ts') })).toBeUndefined();
  });

  const bun = spawnSync('bun', ['--version'], { encoding: 'utf8' });
  const runBun = (args: readonly string[]) =>
    spawnSync('bun', args, { encoding: 'utf8', cwd: dir });

  it.skipIf(bun.status !== 0)('builds the Windows variant with Bun, with its shared module', () => {
    const script = join(dir, 'build.ts');
    writeFileSync(
      script,
      [
        `import { kgxPlatformBunPlugin } from ${JSON.stringify(bunEntry)};`,
        `const result = await Bun.build({ entrypoints: [${JSON.stringify(join(dir, 'main.ts'))}],`,
        "  plugins: [kgxPlatformBunPlugin({ os: 'windows', engine: 'native' })] });",
        'if (!result.success) { console.error(result.logs); process.exit(1); }',
        'console.log(await result.outputs[0].text());',
      ].join('\n'),
    );
    const built = runBun([script]);
    expect(built.status, built.stderr).toBe(0);
    expect(built.stdout).toContain('+windows');
    expect(built.stdout).toMatch(/["']shared["']/);
    expect(built.stdout).not.toMatch(/["']base["']/);
  });

  it.skipIf(bun.status !== 0)('builds imports of data files with Bun', () => {
    // Bun's statSync throws ENOTDIR for `config.json/index.macos.ts`, where Node returns nothing.
    writeFileSync(join(dir, 'config.json'), '{ "name": "kgx" }');
    writeFileSync(
      join(dir, 'data.ts'),
      "import config from './config.json';\nconsole.log(config.name);\n",
    );
    const script = join(dir, 'build-data.ts');
    writeFileSync(
      script,
      [
        `import { kgxPlatformBunPlugin } from ${JSON.stringify(bunEntry)};`,
        `const result = await Bun.build({ entrypoints: [${JSON.stringify(join(dir, 'data.ts'))}],`,
        "  plugins: [kgxPlatformBunPlugin({ os: 'macos', engine: 'native' })] });",
        'if (!result.success) { console.error(result.logs); process.exit(1); }',
        "console.log('built');",
      ].join('\n'),
    );
    const built = runBun([script]);
    expect(built.status, built.stderr).toBe(0);
    expect(built.stdout).toContain('built');
  });

  it.skipIf(bun.status !== 0)('resolves platform files at runtime through a Bun preload', () => {
    const preload = (target: string) => {
      const file = join(dir, `preload-${target}.ts`);
      writeFileSync(
        file,
        `import { kgxPlatformBunRuntimePlugin } from ${JSON.stringify(bunEntry)};\n` +
          `Bun.plugin(kgxPlatformBunRuntimePlugin({ target: { os: '${target}' }, directories: [${JSON.stringify(dir)}] }));\n`,
      );
      return file;
    };
    const macos = runBun(['--preload', preload('macos'), join(dir, 'main.ts')]);
    expect(macos.status, macos.stderr).toBe(0);
    expect(macos.stdout.trim()).toBe('camera=macos');
    const windows = runBun(['--preload', preload('windows'), join(dir, 'main.ts')]);
    expect(windows.stdout.trim()).toBe('camera=shared+windows');
    const linux = runBun(['--preload', preload('linux'), join(dir, 'main.ts')]);
    expect(linux.status).not.toBe(0);
    expect(linux.stderr).toContain('cannot import its own base');
  });
});
