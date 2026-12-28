/**
 * KazumiGX architecture gate: package dependency layering, theme isolation,
 * manifest hygiene, and the authored file-size / directory-size budgets.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const problems: string[] = [];

/** Lower layers may never import higher ones. Groups set the default rank; the IR spine is ranked per package. */
const LAYERS: Readonly<Record<string, number>> = {
  platform: 1,
  graphics: 2,
  core: 2,
  themes: 4,
  renderers: 5,
  components: 6,
  hosts: 7,
  // What the programs of YuzuOS are made of.
  yuzu: 7.5,
  // Engine bindings (crates/engine/packages/*) may only depend on layer 0 (`@kgx/log`).
  engine: 1,
  // Applications, examples and benchmarks may use anything; nothing may depend on them.
  apps: 8,
};
const PACKAGE_RANK: Readonly<Record<string, number>> = {
  '@kgx/log': 0,
  '@kgx/shaders': 0,
  '@kgx/ir': 1,
  '@kgx/theme': 3,
  // The KazumiGX adapter reuses component-level pieces (MediaComposition, SelectInput, Box).
  '@kgx/renderer-native': 6.5,
  // Optional add-ons to the KGX engine renderer.
  '@kgx/renderer-canvas': 6.6,
  '@kgx/terminal': 6.7,
};
const rankOf = (name: string, group: string): number => PACKAGE_RANK[name] ?? LAYERS[group] ?? 99;
// Assembled so this file does not match its own scan.
const FORBIDDEN = [['as unknown', 'as'].join(' '), ['@ts', 'ignore'].join('-')];
const SOURCE_EXT = /\.(ts|tsx|mts|mjs|js)$/;
const IGNORED_DIRS = new Set([
  'node_modules',
  'dist',
  'generated',
  'fixtures',
  'target',
  '.turbo',
  '.cache',
]);

interface Manifest {
  readonly name: string;
  readonly dependencies?: Readonly<Record<string, string>>;
  readonly devDependencies?: Readonly<Record<string, string>>;
  readonly peerDependencies?: Readonly<Record<string, string>>;
}

function isManifest(value: unknown): value is Manifest {
  return (
    typeof value === 'object' && value !== null && typeof Reflect.get(value, 'name') === 'string'
  );
}

const packages = new Map<string, { group: string; dir: string; manifest: Manifest }>();

function register(group: string, dir: string): void {
  let raw: string;
  try {
    raw = readFileSync(join(dir, 'package.json'), 'utf8');
  } catch {
    return; // tooling-only directories such as hosts/legacy carry no manifest yet
  }
  const manifest: unknown = JSON.parse(raw);
  if (!isManifest(manifest)) throw new Error(`${dir}/package.json has no name`);
  packages.set(manifest.name, { group, dir, manifest });
  if (!(group in LAYERS)) problems.push(`${manifest.name}: unknown package group "${group}"`);
  if (/"(\/Users|\/home|[A-Z]:\\)/.test(raw))
    problems.push(`${manifest.name}: machine-specific absolute path in package.json`);
}

const children = (dir: string): string[] => {
  try {
    return readdirSync(join(root, dir)).map((name) => join(root, dir, name));
  } catch {
    return []; // optional workspace roots (examples, benchmarks) may not exist yet
  }
};

for (const group of readdirSync(join(root, 'packages'))) {
  for (const dir of children(join('packages', group))) register(group, dir);
}
// Every other workspace root in pnpm-workspace.yaml.
for (const name of ['native', 'react'])
  register('engine', join(root, 'crates/engine/packages', name));
for (const top of ['apps', 'examples', 'benchmarks']) {
  for (const dir of children(top)) register('apps', dir);
}

for (const [name, { group, manifest }] of packages) {
  const deps = {
    ...manifest.dependencies,
    ...manifest.devDependencies,
    ...manifest.peerDependencies,
  };
  for (const dep of Object.keys(deps)) {
    const target = packages.get(dep);
    if (!target) continue;
    if (rankOf(dep, target.group) > rankOf(name, group)) {
      problems.push(`${name} (${group}) depends on higher layer ${dep} (${target.group})`);
    }
    if (group === 'themes' && target.group === 'themes' && dep !== '@kgx/theme-base') {
      problems.push(
        `${name} depends on another theme ${dep}; themes compose through extendTheme on Base only`,
      );
    }
  }
}

function walk(dir: string, visit: (dir: string, files: string[]) => void): void {
  const entries = readdirSync(dir);
  const files: string[] = [];
  for (const entry of entries) {
    if (IGNORED_DIRS.has(entry)) continue;
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) walk(path, visit);
    else files.push(path);
  }
  visit(dir, files);
}

/**
 * Size and pattern debt carried over from upstream code. An entry may only shrink: a listed file
 * may not grow past its recorded length, a listed directory may not gain files, a listed pattern
 * may not spread to another file, and an entry that is no longer needed must be deleted.
 */
interface Baseline {
  readonly files: Readonly<Record<string, number>>;
  readonly dirs: Readonly<Record<string, number>>;
  readonly patterns: Readonly<Record<string, readonly string[]>>;
}
const baseline: Baseline = JSON.parse(
  readFileSync(join(root, 'scripts/architecture-baseline.json'), 'utf8'),
);
const used = new Set<string>();

const SCANNED = [
  'packages',
  'tooling',
  'scripts',
  'apps',
  'crates/engine/packages/native/js',
  'crates/engine/packages/react/src',
  'crates/engine/packages/host-legacy/src',
];
for (const top of SCANNED) {
  if (children(top).length === 0) continue;
  walk(join(root, top), (dir, files) => {
    const rel = relative(root, dir);
    const authored = files.filter((f) => SOURCE_EXT.test(f));
    const maxFiles = baseline.dirs[rel] ?? 25;
    if (rel in baseline.dirs) used.add(`dir:${rel}`);
    if (authored.length > maxFiles)
      problems.push(`${rel}: ${authored.length} source files (max ${maxFiles})`);
    else if (rel in baseline.dirs && authored.length <= 25)
      problems.push(`${rel}: back within 25 files; remove it from the baseline`);
    for (const file of authored) {
      const path = relative(root, file);
      const text = readFileSync(file, 'utf8');
      const lines = text.replace(/\n$/, '').split('\n').length;
      const maxLines = baseline.files[path] ?? 500;
      if (path in baseline.files) used.add(`file:${path}`);
      if (lines > maxLines) problems.push(`${path}: ${lines} lines (max ${maxLines})`);
      else if (path in baseline.files && lines <= 500)
        problems.push(`${path}: back within 500 lines; remove it from the baseline`);
      const allowed = baseline.patterns[path] ?? [];
      if (path in baseline.patterns) used.add(`patterns:${path}`);
      for (const banned of FORBIDDEN) {
        const found = text.includes(banned);
        if (found && !allowed.includes(banned)) problems.push(`${path}: "${banned}"`);
        if (!found && allowed.includes(banned))
          problems.push(`${path}: no longer contains "${banned}"; remove it from the baseline`);
      }
    }
  });
}
for (const [kind, entries] of [
  ['file', baseline.files],
  ['dir', baseline.dirs],
  ['patterns', baseline.patterns],
] as const) {
  for (const path of Object.keys(entries))
    if (!used.has(`${kind}:${path}`)) problems.push(`baseline ${kind} ${path} no longer exists`);
}

if (problems.length > 0) {
  console.error(problems.map((p) => `✗ ${p}`).join('\n'));
  process.exitCode = 1;
} else {
  console.log(`architecture ok: ${packages.size} packages`);
}
