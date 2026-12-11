/* SPDX-License-Identifier: Apache-2.0. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { appId, appTitle } from '../scaffold/template.js';
import { cliVersion, type CreateIO } from './create.js';

export const KGX_REGISTRY_LINE = '@kgx:registry=https://npm.rsnra.com/';

export const THEMES = {
  mizu: { pkg: '@kgx/theme-mizu', exportName: 'mizu' },
  aero: { pkg: '@kgx/theme-aero', exportName: 'aero' },
  luna: { pkg: '@kgx/theme-luna', exportName: 'luna' },
  classic: { pkg: '@kgx/theme-classic', exportName: 'classic' },
  metro: { pkg: '@kgx/theme-metro', exportName: 'metro' },
} as const;

export type ThemeName = keyof typeof THEMES;

export function isThemeName(value: string): value is ThemeName {
  return Object.hasOwn(THEMES, value);
}

export const initUsage = `  kgx init [--dir <dir>] [--theme <name>] [--kgx-version <ver>] [--dry-run]
      Add KazumiGX to an existing React project: configures .npmrc, adds @kgx/ui and a theme
      (${Object.keys(THEMES).join(', ')}; default mizu), creates kgx.json if absent, and prints
      the provider snippet. Existing files are never overwritten.
`;

type Manager = 'pnpm' | 'npm' | 'yarn' | 'bun';

export function detectPackageManager(dir: string, userAgent: string | undefined): Manager {
  if (existsSync(join(dir, 'pnpm-lock.yaml')) || existsSync(join(dir, 'pnpm-workspace.yaml'))) {
    return 'pnpm';
  }
  if (existsSync(join(dir, 'bun.lock')) || existsSync(join(dir, 'bun.lockb'))) return 'bun';
  if (existsSync(join(dir, 'yarn.lock'))) return 'yarn';
  const fromAgent = userAgent?.split('/')[0];
  if (fromAgent === 'pnpm' || fromAgent === 'yarn' || fromAgent === 'bun') return fromAgent;
  return 'npm';
}

interface PackageJson {
  name?: string;
  description?: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  [key: string]: unknown;
}

export function init(args: readonly string[], io: CreateIO): number {
  const { values, positionals } = parseArgs({
    args: [...args],
    options: {
      dir: { type: 'string' },
      theme: { type: 'string', default: 'mizu' },
      'kgx-version': { type: 'string' },
      'dry-run': { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
    allowPositionals: true,
  });
  if (values.help) {
    io.output(`Usage:\n${initUsage}`);
    return 0;
  }
  if (positionals.length > 0) {
    throw new Error(
      'init takes no positional arguments; use --dir <dir> to target another folder.',
    );
  }
  const theme = values.theme;
  if (!isThemeName(theme)) {
    throw new Error(`Unknown theme "${theme}". Choose one of: ${Object.keys(THEMES).join(', ')}.`);
  }

  const root = resolve(io.cwd, values.dir ?? '.');
  const pkgPath = join(root, 'package.json');
  if (!existsSync(pkgPath)) {
    throw new Error(`No package.json found in ${relative(io.cwd, root) || '.'}.`);
  }
  const kgxVersion = values['kgx-version'] ?? cliVersion();
  if (kgxVersion === '0.0.0') {
    throw new Error('This kgx is an unreleased build; pass --kgx-version <released version>.');
  }

  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as PackageJson;
  const manager = detectPackageManager(root, io.userAgent);
  const themeInfo = THEMES[theme];
  const deps: Record<string, string> = { ...pkg.dependencies };
  const devDeps: Record<string, string> = { ...pkg.devDependencies };
  const addedDeps: string[] = [];

  for (const dep of ['@kgx/ir', '@kgx/ui', themeInfo.pkg]) {
    if (!(dep in deps)) {
      deps[dep] = kgxVersion;
      addedDeps.push(dep);
    }
  }
  if (!('@kgx/identity' in devDeps) && !('@kgx/identity' in deps)) {
    devDeps['@kgx/identity'] = kgxVersion;
    addedDeps.push('@kgx/identity');
  }

  const npmrcPath = join(root, '.npmrc');
  const npmrcExists = existsSync(npmrcPath);
  const npmrcText = npmrcExists ? readFileSync(npmrcPath, 'utf8') : '';
  const needsNpmrc = !npmrcText.includes('@kgx:registry=');

  const pnpmWsPath = join(root, 'pnpm-workspace.yaml');
  const needsPnpmWs = manager === 'pnpm' && !existsSync(pnpmWsPath);

  const kgxJsonPath = join(root, 'kgx.json');
  const needsKgxJson = !existsSync(kgxJsonPath);
  const pkgName = pkg.name ?? basename(root);

  const shown = relative(io.cwd, root) || '.';
  const actions: string[] = [];
  if (addedDeps.length) actions.push(`~ package.json (add ${addedDeps.join(', ')})`);
  if (needsNpmrc) actions.push(`${npmrcExists ? '~' : '+'} .npmrc`);
  if (needsPnpmWs) actions.push('+ pnpm-workspace.yaml');
  if (needsKgxJson) actions.push('+ kgx.json');

  if (values['dry-run']) {
    io.output(
      `Would initialize KazumiGX ${kgxVersion} (${manager}, theme ${theme}) in ${shown}:\n`,
    );
    for (const action of actions) io.output(`  ${action}\n`);
    if (!actions.length) io.output('  (already configured)\n');
    return 0;
  }

  if (addedDeps.length) {
    pkg.dependencies = Object.fromEntries(
      Object.entries(deps).sort(([a], [b]) => a.localeCompare(b)),
    );
    pkg.devDependencies = Object.fromEntries(
      Object.entries(devDeps).sort(([a], [b]) => a.localeCompare(b)),
    );
    writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`);
  }
  if (needsNpmrc) {
    const prefix = npmrcExists && npmrcText.length && !npmrcText.endsWith('\n') ? '\n' : '';
    writeFileSync(npmrcPath, `${npmrcText}${prefix}${KGX_REGISTRY_LINE}\n`);
  }
  if (needsPnpmWs) {
    writeFileSync(pnpmWsPath, "minimumReleaseAgeExclude:\n  - '@kgx/*'\n");
  }
  if (needsKgxJson) {
    const identity = {
      $schema: './node_modules/@kgx/identity/schema.json',
      name: appTitle(pkgName),
      id: appId(pkgName),
      build: 1,
      ...(pkg.description ? { description: pkg.description } : {}),
    };
    writeFileSync(kgxJsonPath, `${JSON.stringify(identity, null, 2)}\n`);
  }

  io.output(`Initialized KazumiGX ${kgxVersion} (${manager}, theme ${theme}) in ${shown}.\n`);
  for (const action of actions) io.output(`  ${action}\n`);
  io.output(
    `\nNext:\n  ${manager} install\n\nWrap your React root with:\n` +
      `  import { KgxUiProvider } from '@kgx/ui';\n` +
      `  import { ${themeInfo.exportName} } from '${themeInfo.pkg}';\n\n` +
      `  <KgxUiProvider design={${themeInfo.exportName}}>\n    <App />\n  </KgxUiProvider>\n`,
  );
  return 0;
}
