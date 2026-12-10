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
};
const PACKAGE_RANK: Readonly<Record<string, number>> = {
  '@kazumigx/shaders': 0,
  '@kazumigx/ir': 1,
  '@kazumigx/theme': 3,
  // The KazumiGX adapter reuses component-level pieces (MediaComposition, SelectInput, Box).
  '@kazumigx/renderer-native': 6.5,
  // Optional add-ons to the KGX engine renderer.
  '@kazumigx/canvas-kgx': 6.6,
  '@kazumigx/terminal': 6.7,
};
const rankOf = (name: string, group: string): number => PACKAGE_RANK[name] ?? LAYERS[group] ?? 99;
// Assembled so this file does not match its own scan.
const FORBIDDEN = [['as unknown', 'as'].join(' '), ['@ts', 'ignore'].join('-')];
const SOURCE_EXT = /\.(ts|tsx|mts|mjs|js)$/;
const IGNORED_DIRS = new Set(['node_modules', 'dist', 'generated', 'fixtures', 'target', '.turbo']);

interface Manifest {
  readonly name: string;
  readonly dependencies?: Readonly<Record<string, string>>;
  readonly devDependencies?: Readonly<Record<string, string>>;
}

function isManifest(value: unknown): value is Manifest {
  return (
    typeof value === 'object' && value !== null && typeof Reflect.get(value, 'name') === 'string'
  );
}

const packages = new Map<string, { group: string; dir: string; manifest: Manifest }>();
for (const group of readdirSync(join(root, 'packages'))) {
  for (const name of readdirSync(join(root, 'packages', group))) {
    const dir = join(root, 'packages', group, name);
    let raw: string;
    try {
      raw = readFileSync(join(dir, 'package.json'), 'utf8');
    } catch {
      continue; // tooling-only directories such as hosts/legacy carry no manifest yet
    }
    const manifest: unknown = JSON.parse(raw);
    if (!isManifest(manifest)) throw new Error(`${dir}/package.json has no name`);
    packages.set(manifest.name, { group, dir, manifest });
    if (!(group in LAYERS)) problems.push(`${manifest.name}: unknown package group "${group}"`);
    if (/"(\/Users|\/home|[A-Z]:\\)/.test(raw))
      problems.push(`${manifest.name}: machine-specific absolute path in package.json`);
  }
}

for (const [name, { group, manifest }] of packages) {
  const deps = { ...manifest.dependencies, ...manifest.devDependencies };
  for (const dep of Object.keys(deps)) {
    const target = packages.get(dep);
    if (!target) continue;
    if (rankOf(dep, target.group) > rankOf(name, group)) {
      problems.push(`${name} (${group}) depends on higher layer ${dep} (${target.group})`);
    }
    if (group === 'themes' && target.group === 'themes' && dep !== '@kazumigx/theme-base') {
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

for (const top of ['packages', 'tooling', 'scripts']) {
  walk(join(root, top), (dir, files) => {
    const authored = files.filter((f) => SOURCE_EXT.test(f));
    if (authored.length > 25)
      problems.push(`${relative(root, dir)}: ${authored.length} source files (max 25)`);
    for (const file of authored) {
      const lines = readFileSync(file, 'utf8').replace(/\n$/, '').split('\n').length;
      if (lines > 500) problems.push(`${relative(root, file)}: ${lines} lines (max 500)`);
      const text = readFileSync(file, 'utf8');
      for (const banned of FORBIDDEN)
        if (text.includes(banned)) problems.push(`${relative(root, file)}: "${banned}"`);
    }
  });
}

if (problems.length > 0) {
  console.error(problems.map((p) => `✗ ${p}`).join('\n'));
  process.exitCode = 1;
} else {
  console.log(`architecture ok: ${packages.size} packages`);
}
