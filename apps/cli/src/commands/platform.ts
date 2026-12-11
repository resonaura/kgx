/* SPDX-License-Identifier: Apache-2.0. */
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmdirSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import {
  PLATFORMS,
  collisions,
  isPlatformTarget,
  planCrossAppFiles,
  planPlatformFiles,
  writePlan,
  type PlannedFile,
  type PlatformTarget,
} from '../scaffold/template.js';
import { cliVersion, type CreateIO } from './create.js';

export const platformUsage = `  kgx platform add <web|desktop|mobile> [--dir <dir>] [--kgx-version <ver>] [--dry-run]
      Add a platform target to a KazumiGX project, converting a single-target project to the
      cross workspace layout (app/ plus one folder per target) when needed.
`;

interface Manifest {
  name?: string;
  version?: string;
  private?: boolean;
  type?: string;
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  [key: string]: unknown;
}

function readManifest(dir: string): Manifest {
  const file = join(dir, 'package.json');
  if (!existsSync(file)) throw new Error(`No package.json found in ${dir}.`);
  return JSON.parse(readFileSync(file, 'utf8')) as Manifest;
}

function detectKgxVersion(root: string): string | undefined {
  const candidates = [
    join(root, 'package.json'),
    join(root, 'app/package.json'),
    ...PLATFORMS.map((p) => join(root, p, 'package.json')),
  ];
  for (const file of candidates) {
    if (!existsSync(file)) continue;
    const pkg = JSON.parse(readFileSync(file, 'utf8')) as Manifest;
    for (const map of [pkg.dependencies, pkg.devDependencies]) {
      for (const [dep, ver] of Object.entries(map ?? {})) {
        if (dep.startsWith('@kgx/') && !ver.startsWith('workspace:')) return ver;
      }
    }
  }
  return undefined;
}

function detectSingleTarget(root: string, pkg: Manifest): PlatformTarget | 'empty' {
  const deps = { ...pkg.dependencies, ...pkg.devDependencies };
  if (deps.expo || existsSync(join(root, 'app.config.ts'))) return 'mobile';
  if (deps['@kgx/native'] || existsSync(join(root, 'scripts/build.ts'))) return 'desktop';
  if (deps.vite || existsSync(join(root, 'vite.config.ts'))) return 'web';
  return 'empty';
}

function workspaceYaml(targets: readonly PlatformTarget[]): string {
  const koffi = targets.includes('desktop');
  return [
    '# pnpm settings; npm, Yarn and Bun ignore this file.',
    'packages:',
    '  - app',
    ...targets.map((t) => `  - ${t}`),
    "# KazumiGX releases are fresh by design: take them without pnpm's release-age delay.",
    'minimumReleaseAgeExclude:',
    "  - '@kgx/*'",
    koffi
      ? '# koffi is the desktop FFI behind @kgx/haptics and @kgx/touchbar; it ships prebuilt binaries.'
      : '# koffi is the desktop FFI behind @kgx/haptics and @kgx/touchbar; this target does not load it.',
    'allowBuilds:',
    `  koffi: ${koffi ? 'true' : 'false'}`,
    '',
  ].join('\n');
}

function workspacePackageJson(
  name: string,
  version: string,
  targets: readonly PlatformTarget[],
): string {
  const scripts: Record<string, string> = {};
  const first = targets[0];
  if (first) scripts.dev = `pnpm run dev:${first}`;
  for (const t of targets) scripts[`dev:${t}`] = `pnpm --filter ${name}-${t} dev`;
  scripts.build = targets.map((t) => `pnpm run build:${t}`).join(' && ');
  for (const t of targets) scripts[`build:${t}`] = `pnpm --filter ${name}-${t} build`;
  scripts.typecheck = 'pnpm -r run typecheck';
  return `${JSON.stringify({ name, version, private: true, type: 'module', scripts }, null, 2)}\n`;
}

function updateWorkspaceYaml(existing: string, target: PlatformTarget): string {
  let out = existing;
  if (/^packages:\s*$/m.test(out)) {
    out = out.replace(/^(packages:\r?\n(?:[ \t]+-[^\n]+\r?\n)*)/m, `$1  - ${target}\n`);
  } else {
    out = `packages:\n  - app\n  - ${target}\n${out}`;
  }
  if (target === 'desktop') out = out.replace(/^(\s*koffi:\s*)false/m, '$1true');
  return out;
}

function collectMoves(
  root: string,
  existing: PlatformTarget | 'empty',
): { readonly from: string; readonly to: string }[] {
  const moves: { from: string; to: string }[] = [];
  if (existsSync(join(root, 'src/app.tsx'))) {
    moves.push({ from: 'src/app.tsx', to: 'app/src/app.tsx' });
  }
  if (existing === 'empty') return moves;
  const perTarget: Readonly<Record<PlatformTarget, readonly string[]>> = {
    web: ['index.html', 'vite.config.ts', 'tsconfig.json'],
    desktop: ['scripts', 'tsconfig.json'],
    mobile: ['index.ts', 'app.json', 'app.config.ts', 'tsconfig.json'],
  };
  for (const entry of perTarget[existing]) {
    if (existsSync(join(root, entry))) moves.push({ from: entry, to: `${existing}/${entry}` });
  }
  const srcDir = join(root, 'src');
  if (existsSync(srcDir) && statSync(srcDir).isDirectory()) {
    for (const entry of readdirSync(srcDir).sort()) {
      if (entry === 'app.tsx') continue;
      moves.push({ from: `src/${entry}`, to: `${existing}/src/${entry}` });
    }
  }
  return moves;
}

function rewriteMovedTarget(root: string, target: PlatformTarget, appPkgName: string): void {
  const mainPath = join(root, target, 'src/main.tsx');
  if (existsSync(mainPath)) {
    let text = readFileSync(mainPath, 'utf8').replaceAll("'./app'", `'${appPkgName}'`);
    if (target === 'desktop') text = text.replaceAll("'../kgx.json'", "'../../kgx.json'");
    writeFileSync(mainPath, text);
  }
  if (target === 'web') {
    const vite = join(root, 'web/vite.config.ts');
    if (existsSync(vite)) {
      writeFileSync(
        vite,
        readFileSync(vite, 'utf8').replace(/kgxIdentity\(\)/, "kgxIdentity({ project: '..' })"),
      );
    }
  } else if (target === 'desktop') {
    const build = join(root, 'desktop/scripts/build.ts');
    if (existsSync(build)) {
      let text = readFileSync(build, 'utf8');
      if (!text.includes("from 'node:path'")) {
        text = `import { resolve } from 'node:path';\n${text}`;
      }
      text = text.replace(
        /prepareDesktop\(\)/,
        "prepareDesktop({ project: '..', outDir: resolve('dist') })",
      );
      writeFileSync(build, text);
    }
  } else if (target === 'mobile') {
    const cfg = join(root, 'mobile/app.config.ts');
    if (existsSync(cfg)) {
      const text = readFileSync(cfg, 'utf8')
        .replaceAll("'./kgx.json'", "'../kgx.json'")
        .replaceAll("'./package.json'", "'../package.json'")
        .replaceAll("'./assets/icon.png'", "'../assets/icon.png'");
      writeFileSync(cfg, text);
    }
  }
}

function mergeExtraAppDeps(appPkg: PlannedFile, oldPkg: Manifest): PlannedFile {
  const parsed = JSON.parse(String(appPkg.contents)) as Manifest;
  const targetOnly = new Set([
    '@kgx/native',
    '@kgx/react',
    '@kgx/renderer-native',
    '@kgx/renderer-mobile',
    '@kgx/renderer-dom',
    'expo',
    'react-dom',
    'react-native',
    'react-native-safe-area-context',
    'react-native-svg',
    'react',
  ]);
  const deps: Record<string, string> = { ...parsed.dependencies };
  for (const [dep, ver] of Object.entries(oldPkg.dependencies ?? {})) {
    if (!targetOnly.has(dep) && !(dep in deps)) deps[dep] = ver;
  }
  parsed.dependencies = deps;
  return { path: appPkg.path, contents: `${JSON.stringify(parsed, null, 2)}\n` };
}

export function platform(args: readonly string[], io: CreateIO): number {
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
    io.output(`Usage:\n${platformUsage}`);
    return 0;
  }
  const [sub, targetName] = positionals;
  if (sub !== 'add' || positionals.length !== 2 || !targetName) {
    throw new Error('Usage: kgx platform add <web|desktop|mobile>');
  }
  if (!isPlatformTarget(targetName)) {
    throw new Error(`Unknown platform "${targetName}". Choose one of: ${PLATFORMS.join(', ')}.`);
  }

  const root = resolve(io.cwd, values.dir ?? '.');
  const pkg = readManifest(root);
  const name = pkg.name ?? 'app';
  const version = pkg.version ?? '0.1.0';
  const kgxVersion = values['kgx-version'] ?? detectKgxVersion(root) ?? cliVersion();
  const shown = relative(io.cwd, root) || '.';
  const isCross = existsSync(join(root, 'app/package.json'));

  if (isCross) {
    if (existsSync(join(root, targetName))) {
      throw new Error(`Platform "${targetName}" already exists in ${shown}.`);
    }
    const plan = planPlatformFiles(targetName, { name, kgxVersion });
    const taken = collisions(root, plan);
    if (taken.length) throw new Error(`Refusing to overwrite: ${taken.join(', ')}`);

    if (values['dry-run']) {
      io.output(`Would add platform ${targetName} (KazumiGX ${kgxVersion}) to ${shown}:\n`);
      for (const { path } of plan) io.output(`  + ${path}\n`);
      io.output('  ~ package.json\n  ~ pnpm-workspace.yaml\n');
      return 0;
    }

    writePlan(root, plan);
    const existingTargets = PLATFORMS.filter((p) => existsSync(join(root, p)));
    const scripts: Record<string, string> = { ...pkg.scripts };
    scripts[`dev:${targetName}`] = `pnpm --filter ${name}-${targetName} dev`;
    scripts[`build:${targetName}`] = `pnpm --filter ${name}-${targetName} build`;
    scripts.build = existingTargets.map((t) => `pnpm run build:${t}`).join(' && ');
    if (!scripts.dev) scripts.dev = `pnpm run dev:${targetName}`;
    pkg.scripts = scripts;
    writeFileSync(join(root, 'package.json'), `${JSON.stringify(pkg, null, 2)}\n`);
    const wsPath = join(root, 'pnpm-workspace.yaml');
    const wsText = existsSync(wsPath)
      ? updateWorkspaceYaml(readFileSync(wsPath, 'utf8'), targetName)
      : workspaceYaml(existingTargets);
    writeFileSync(wsPath, wsText);
    io.output(`Added platform ${targetName} to ${shown}.\n`);
    io.output(`\nNext:\n  pnpm install\n  pnpm dev:${targetName}\n`);
    return 0;
  }

  if (!existsSync(join(root, 'src/app.tsx'))) {
    throw new Error(
      `No KazumiGX app found in ${shown} (expected app/package.json or src/app.tsx).`,
    );
  }
  const existing = detectSingleTarget(root, pkg);
  if (existing === targetName) {
    throw new Error(`This project already targets "${targetName}".`);
  }

  const moves = collectMoves(root, existing);
  const targets: PlatformTarget[] = existing === 'empty' ? [targetName] : [existing, targetName];
  const appFiles = planCrossAppFiles({ name, kgxVersion }).map((file) =>
    file.path === 'app/package.json' ? mergeExtraAppDeps(file, pkg) : file,
  );
  const newTargetFiles = planPlatformFiles(targetName, { name, kgxVersion });
  const existingExtras: PlannedFile[] = [];
  if (existing !== 'empty') {
    const templateForExisting = planPlatformFiles(existing, { name, kgxVersion });
    const existingPkg = templateForExisting.find((f) => f.path === `${existing}/package.json`);
    if (existingPkg) existingExtras.push(existingPkg);
    if (existing === 'mobile') {
      const metro = templateForExisting.find((f) => f.path === 'mobile/metro.config.js');
      if (metro) existingExtras.push(metro);
    }
  }
  const planned = [...appFiles, ...existingExtras, ...newTargetFiles];
  const taken = collisions(root, planned);
  if (taken.length) throw new Error(`Refusing to overwrite: ${taken.join(', ')}`);

  if (values['dry-run']) {
    io.output(
      `Would convert ${name} (${existing}) to cross workspace and add ${targetName} in ${shown}:\n`,
    );
    for (const move of moves) io.output(`  > ${move.from} -> ${move.to}\n`);
    for (const { path } of planned) io.output(`  + ${path}\n`);
    io.output('  ~ package.json\n  ~ pnpm-workspace.yaml\n');
    return 0;
  }

  for (const { from, to } of moves) {
    const dest = join(root, to);
    mkdirSync(dirname(dest), { recursive: true });
    renameSync(join(root, from), dest);
  }
  const oldSrc = join(root, 'src');
  if (existsSync(oldSrc) && readdirSync(oldSrc).length === 0) rmdirSync(oldSrc);

  writePlan(root, planned);
  if (existing !== 'empty') rewriteMovedTarget(root, existing, `${name}-app`);
  writeFileSync(join(root, 'package.json'), workspacePackageJson(name, version, targets));
  writeFileSync(join(root, 'pnpm-workspace.yaml'), workspaceYaml(targets));
  io.output(`Converted ${name} to cross workspace (${targets.join(', ')}) in ${shown}.\n`);
  io.output(`\nNext:\n  pnpm install\n  pnpm dev:${targetName}\n`);
  return 0;
}
