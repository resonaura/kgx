/* SPDX-License-Identifier: Apache-2.0. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { cliVersion, type CreateIO } from './create.js';
import { THEMES, isThemeName } from './init.js';

export const FEATURES = ['theme', 'charts', 'terminal', 'haptics', 'touchbar', 'retro'] as const;
export type FeatureName = (typeof FEATURES)[number];

export const addUsage = `  kgx add <feature> [name] [--dir <dir>] [--kgx-version <ver>] [--dry-run]
      Add a KazumiGX feature to the project without overwriting existing files:
        theme <name>  Add a theme package (${Object.keys(THEMES).join(', ')})
        charts        Add @kgx/charts
        terminal      Add @kgx/terminal
        haptics       Add @kgx/haptics
        touchbar      Add @kgx/touchbar (desktop target)
        retro         Add an isolated legacy/ Windows target (kept out of modern bundles)
`;

interface PackageJson {
  name?: string;
  version?: string;
  private?: boolean;
  type?: string;
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  [key: string]: unknown;
}

function readPkg(path: string): PackageJson {
  return JSON.parse(readFileSync(path, 'utf8')) as PackageJson;
}

function writePkg(path: string, pkg: PackageJson): void {
  if (pkg.dependencies) {
    pkg.dependencies = Object.fromEntries(
      Object.entries(pkg.dependencies).sort(([a], [b]) => a.localeCompare(b)),
    );
  }
  if (pkg.devDependencies) {
    pkg.devDependencies = Object.fromEntries(
      Object.entries(pkg.devDependencies).sort(([a], [b]) => a.localeCompare(b)),
    );
  }
  writeFileSync(path, `${JSON.stringify(pkg, null, 2)}\n`);
}

function detectVersion(root: string): string | undefined {
  for (const rel of [
    'package.json',
    'app/package.json',
    'web/package.json',
    'desktop/package.json',
  ]) {
    const file = join(root, rel);
    if (!existsSync(file)) continue;
    const pkg = readPkg(file);
    for (const map of [pkg.dependencies, pkg.devDependencies]) {
      for (const [dep, ver] of Object.entries(map ?? {})) {
        if (dep.startsWith('@kgx/') && !ver.startsWith('workspace:')) return ver;
      }
    }
  }
  return undefined;
}

function addDependency(
  pkgPath: string,
  dep: string,
  version: string,
  dev: boolean,
  dryRun: boolean,
): boolean {
  const pkg = readPkg(pkgPath);
  const map: Record<string, string> = dev ? { ...pkg.devDependencies } : { ...pkg.dependencies };
  if (dep in map) return false;
  map[dep] = version;
  if (dev) pkg.devDependencies = map;
  else pkg.dependencies = map;
  if (!dryRun) writePkg(pkgPath, pkg);
  return true;
}

function enableKoffiBuild(root: string, dryRun: boolean): boolean {
  const wsPath = join(root, 'pnpm-workspace.yaml');
  if (!existsSync(wsPath)) return false;
  const text = readFileSync(wsPath, 'utf8');
  if (!/^\s*koffi:\s*false\b/m.test(text)) return false;
  if (!dryRun) {
    writeFileSync(wsPath, text.replace(/^(\s*koffi:\s*)false\b/m, '$1true'));
  }
  return true;
}

function addRetroTarget(
  root: string,
  rootPkg: PackageJson,
  kgxVersion: string,
  dryRun: boolean,
): { readonly changes: readonly string[]; readonly next: string } {
  const legacyDir = join(root, 'legacy');
  const pkgPath = join(legacyDir, 'package.json');
  const buildPath = join(legacyDir, 'scripts/build.ts');
  for (const file of [pkgPath, buildPath]) {
    if (existsSync(file)) {
      throw new Error(`Refusing to overwrite: ${relative(root, file)}`);
    }
  }
  const name = rootPkg.name ?? 'app';
  const legacyPkg = {
    name: `${name}-legacy`,
    version: rootPkg.version ?? '0.1.0',
    private: true,
    type: 'module',
    scripts: {
      'build:res': 'node scripts/build.ts',
    },
    dependencies: {
      '@kgx/theme-classic': kgxVersion,
      '@kgx/theme-luna': kgxVersion,
    },
    devDependencies: {
      '@kgx/identity': kgxVersion,
    },
  };
  const buildScript = [
    '// Builds the compiled Win32 .res (legacy BMP icons, VERSIONINFO, manifest) and optional',
    '// resources/icons.dll from the root kgx.json for KGX_LEGACY_RES, isolated from modern bundles.',
    "import { resolve } from 'node:path';",
    "import { prepareLegacyWindows } from '@kgx/identity';",
    '',
    "const out = await prepareLegacyWindows({ project: '..', outDir: resolve('dist') });",
    'for (const warning of out.warnings) console.warn(warning);',
    'console.log(`Built legacy Windows resources at ${out.resource}`);',
    '',
  ].join('\n');

  const changes = ['+ legacy/package.json', '+ legacy/scripts/build.ts'];
  const wsPath = join(root, 'pnpm-workspace.yaml');
  const hasWorkspacePackages =
    existsSync(wsPath) && /^packages:\s*$/m.test(readFileSync(wsPath, 'utf8'));
  if (hasWorkspacePackages) changes.push('~ pnpm-workspace.yaml');
  changes.push('~ package.json');

  if (!dryRun) {
    mkdirSync(dirname(buildPath), { recursive: true });
    writeFileSync(pkgPath, `${JSON.stringify(legacyPkg, null, 2)}\n`, { flag: 'wx' });
    writeFileSync(buildPath, buildScript, { flag: 'wx' });
    if (hasWorkspacePackages) {
      const ws = readFileSync(wsPath, 'utf8');
      if (!/^\s*-\s*legacy\s*$/m.test(ws)) {
        writeFileSync(
          wsPath,
          ws.replace(/^(packages:\r?\n(?:[ \t]+-[^\n]+\r?\n)*)/m, '$1  - legacy\n'),
        );
      }
    }
    const scripts: Record<string, string> = { ...rootPkg.scripts };
    if (!scripts['build:legacy']) {
      scripts['build:legacy'] = hasWorkspacePackages
        ? `pnpm --filter ${name}-legacy build:res`
        : 'node legacy/scripts/build.ts';
      rootPkg.scripts = scripts;
      writePkg(join(root, 'package.json'), rootPkg);
    }
  }
  return {
    changes,
    next: '  pnpm install\n  pnpm run build:legacy   # generates legacy/dist/<app>.res for KGX_LEGACY_RES',
  };
}

export function add(args: readonly string[], io: CreateIO): number {
  const { values, positionals } = parseArgs({
    args: [...args],
    options: {
      dir: { type: 'string' },
      'kgx-version': { type: 'string' },
      'dry-run': { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
    allowPositionals: true,
  });
  if (values.help || positionals.length === 0) {
    io.output(`Usage:\n${addUsage}`);
    return 0;
  }
  const [feature, extra] = positionals;
  if (!feature || !(FEATURES as readonly string[]).includes(feature)) {
    throw new Error(`Unknown feature "${feature ?? ''}". Choose one of: ${FEATURES.join(', ')}.`);
  }

  const root = resolve(io.cwd, values.dir ?? '.');
  const rootPkgPath = join(root, 'package.json');
  if (!existsSync(rootPkgPath)) {
    throw new Error(`No package.json found in ${relative(io.cwd, root) || '.'}.`);
  }
  const kgxVersion = values['kgx-version'] ?? detectVersion(root) ?? cliVersion();
  const dryRun = Boolean(values['dry-run']);
  const shown = relative(io.cwd, root) || '.';

  if (feature === 'retro') {
    if (extra) throw new Error('kgx add retro takes no extra arguments.');
    const rootPkg = readPkg(rootPkgPath);
    const { changes, next } = addRetroTarget(root, rootPkg, kgxVersion, dryRun);
    io.output(
      `${dryRun ? 'Would add' : 'Added'} isolated legacy Windows target (retro) in ${shown}:\n`,
    );
    for (const change of changes) io.output(`  ${change}\n`);
    if (!dryRun) io.output(`\nNext:\n${next}\n`);
    return 0;
  }

  const isCross = existsSync(join(root, 'app/package.json'));
  const uiPkgPath = isCross ? join(root, 'app/package.json') : rootPkgPath;
  const desktopPkgPath = existsSync(join(root, 'desktop/package.json'))
    ? join(root, 'desktop/package.json')
    : rootPkgPath;

  let dep: string;
  let targetPkgPath = uiPkgPath;
  let needsKoffi = false;
  let snippet = '';

  if (feature === 'theme') {
    if (!extra || !isThemeName(extra)) {
      throw new Error(`Usage: kgx add theme <${Object.keys(THEMES).join('|')}>`);
    }
    const info = THEMES[extra];
    dep = info.pkg;
    snippet = `import { ${info.exportName} } from '${info.pkg}';`;
  } else {
    if (extra) throw new Error(`kgx add ${feature} takes no extra arguments.`);
    if (feature === 'charts') {
      dep = '@kgx/charts';
      snippet = "import { StatGraphCard } from '@kgx/charts';";
    } else if (feature === 'terminal') {
      dep = '@kgx/terminal';
      snippet = "import { KgxXtermTerminal } from '@kgx/terminal';";
    } else if (feature === 'haptics') {
      dep = '@kgx/haptics';
      needsKoffi = true;
      snippet = "import { HapticController } from '@kgx/haptics';";
    } else {
      dep = '@kgx/touchbar';
      targetPkgPath = desktopPkgPath;
      needsKoffi = true;
      snippet = "import { TouchBarController } from '@kgx/touchbar';";
    }
  }

  const changedPkg = addDependency(targetPkgPath, dep, kgxVersion, false, dryRun);
  const changedWs = needsKoffi ? enableKoffiBuild(root, dryRun) : false;
  const relPkg = relative(root, targetPkgPath) || 'package.json';
  const changes: string[] = [];
  if (changedPkg) changes.push(`~ ${relPkg} (add ${dep}@${kgxVersion})`);
  if (changedWs) changes.push('~ pnpm-workspace.yaml (allowBuilds.koffi: true)');

  io.output(`${dryRun ? 'Would add' : 'Added'} ${dep} in ${shown}:\n`);
  for (const change of changes) io.output(`  ${change}\n`);
  if (!changes.length) io.output(`  (${dep} is already installed in ${relPkg})\n`);
  if (!dryRun) {
    io.output(`\nNext:\n  pnpm install\n\nUse:\n  ${snippet}\n`);
  }
  return 0;
}
