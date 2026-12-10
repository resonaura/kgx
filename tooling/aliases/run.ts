/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

// Generates `aliases.ts` beside each public entry that exports Haus-named API, giving every
// `Haus*` / `HAUS_*` / `useHaus*` / `createHaus*` export a `Kgx*` twin (K3.7). Extracted sources
// keep their Haus names so Haus can re-export KGX unchanged. `--check` fails on drift.

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { format, resolveConfig } from 'prettier';

type Kind = 'type' | 'value';
type Exports = Map<string, Kind>;

const ROOT = resolve(import.meta.dirname, '../..');
/** `index.ts` → `aliases.ts`; any other entry `x.ts` → `x-aliases.ts`. */
export function aliasFileFor(entry: string): string {
  const base = entry
    .split('/')
    .pop()!
    .replace(/\.tsx?$/, '');
  return join(dirname(entry), base === 'index' ? 'aliases.ts' : `${base}-aliases.ts`);
}

const isAliasModule = (spec: string) => /(?:^|[/-])aliases(?:\.js|\.tsx?)$/.test(spec);

const specOf = (file: string) =>
  `./${file
    .split('/')
    .pop()!
    .replace(/\.tsx?$/, '.js')}`;

/** Haus palette names are theme data, not framework API. */
const KEEP = new Set(['HAUS_DARK_PALETTE', 'HAUS_LIGHT_PALETTE']);

export function kgxName(name: string): string | undefined {
  if (KEEP.has(name)) return undefined;
  const m = /^(use|create)?(Haus|HAUS_)(?=[A-Z])/.exec(name);
  if (!m) return undefined;
  const prefix = m[2] === 'HAUS_' ? 'KGX_' : 'Kgx';
  return `${m[1] ?? ''}${prefix}${name.slice(m[0].length)}`;
}

function resolveModule(from: string, spec: string): string | undefined {
  if (!spec.startsWith('.')) return undefined;
  const base = resolve(dirname(from), spec.replace(/\.js$/, ''));
  for (const candidate of [
    `${base}.ts`,
    `${base}.tsx`,
    join(base, 'index.ts'),
    join(base, 'index.tsx'),
  ]) {
    if (existsSync(candidate)) return candidate;
  }
  throw new Error(`Cannot resolve ${spec} from ${relative(ROOT, from)}`);
}

const cache = new Map<string, Exports>();
const DECL =
  /^export\s+(?:declare\s+)?(?:default\s+)?(?:abstract\s+)?(?:async\s+)?(interface|type|const|let|var|function\*?|class|enum)\s+([A-Za-z_$][\w$]*)/gm;
const NAMED = /^export\s+(type\s+)?\{([^}]*)\}\s*(?:from\s+'([^']+)')?/gm;
const STAR = /^export\s+(type\s+)?\*\s+from\s+'([^']+)'/gm;

function strip(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

/** Top-level export names of a module and whether each is a type or a value. */
export function moduleExports(file: string, seen = new Set<string>()): Exports {
  const hit = cache.get(file);
  if (hit) return hit;
  if (seen.has(file)) return new Map();
  seen.add(file);
  const source = strip(readFileSync(file, 'utf8'));
  const out: Exports = new Map();
  const local = new Map<string, Kind>();
  for (const m of source.matchAll(DECL)) {
    // A name declared as both a type and a value (`const X` + `type X`) is a value.
    const kind: Kind = m[1] === 'interface' || m[1] === 'type' ? 'type' : 'value';
    if (local.get(m[2]!) === 'value') continue;
    local.set(m[2]!, kind);
    out.set(m[2]!, kind);
  }
  // Local `class`/`function`/`const` declared without export and re-exported by `export { }`.
  const declared = new Map<string, Kind>();
  for (const m of source.matchAll(
    /^(?:declare\s+)?(interface|type|const|let|function|class|enum)\s+([A-Za-z_$][\w$]*)/gm,
  )) {
    if (declared.get(m[2]!) === 'value') continue;
    declared.set(m[2]!, m[1] === 'interface' || m[1] === 'type' ? 'type' : 'value');
  }
  for (const m of source.matchAll(STAR)) {
    if (isAliasModule(m[2]!)) continue;
    const target = resolveModule(file, m[2]!);
    if (!target) continue;
    for (const [name, kind] of moduleExports(target, seen)) {
      if (name !== 'default' && !out.has(name)) out.set(name, m[1] ? 'type' : kind);
    }
  }
  for (const m of source.matchAll(NAMED)) {
    if (m[3] && isAliasModule(m[3])) continue;
    const target = m[3] ? resolveModule(file, m[3]) : undefined;
    const upstream = target ? moduleExports(target, seen) : undefined;
    for (const part of m[2]!
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean)) {
      const pm = /^(type\s+)?([\w$]+)(?:\s+as\s+([\w$]+))?$/.exec(part);
      if (!pm) throw new Error(`Unparsed export '${part}' in ${relative(ROOT, file)}`);
      const [, typeOnly, name, alias] = pm;
      let kind: Kind = upstream?.get(name!) ?? local.get(name!) ?? declared.get(name!) ?? 'value';
      if (m[1] || typeOnly) kind = 'type';
      if (m[3] && !target) continue; // external package re-export: not ours to alias
      out.set(alias ?? name!, kind);
    }
  }
  cache.set(file, out);
  return out;
}

const HEADER = `/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

// Generated by tooling/aliases/run.ts — do not edit. KazumiGX names for the Haus-named API
// exported beside this file; both names refer to the same binding.
`;

export function renderAliases(entry: string): string | undefined {
  const exports = moduleExports(entry);
  const values: string[] = [];
  const types: string[] = [];
  for (const [name, kind] of [...exports].sort(([a], [b]) => a.localeCompare(b))) {
    const twin = kgxName(name);
    if (!twin || exports.has(twin)) continue;
    (kind === 'type' ? types : values).push(`  ${name} as ${twin},`);
  }
  if (values.length === 0 && types.length === 0) return undefined;
  const spec = `'${specOf(entry)}'`;
  let text = HEADER;
  if (values.length) text += `\nexport {\n${values.join('\n')}\n} from ${spec};\n`;
  if (types.length) text += `\nexport type {\n${types.join('\n')}\n} from ${spec};\n`;
  return text;
}

interface Target {
  readonly pkg: string;
  readonly entry: string;
  readonly output: string;
}

/** Public entries (package.json `exports[*].types`) of every workspace package under packages/. */
export function targets(): Target[] {
  const out: Target[] = [];
  for (const group of readdirSync(join(ROOT, 'packages'))) {
    const groupDir = join(ROOT, 'packages', group);
    for (const name of existsSync(groupDir) ? readdirSync(groupDir) : []) {
      const manifest = join(groupDir, name, 'package.json');
      if (!existsSync(manifest)) continue;
      const pkg = JSON.parse(readFileSync(manifest, 'utf8')) as {
        name: string;
        exports?: Record<string, { types?: string } | string>;
      };
      for (const value of Object.values(pkg.exports ?? {})) {
        const types = typeof value === 'string' ? value : value.types;
        if (!types || !/\.tsx?$/.test(types) || /aliases\.tsx?$/.test(types)) continue;
        const entry = join(groupDir, name, types);
        out.push({ pkg: pkg.name, entry, output: aliasFileFor(entry) });
      }
    }
  }
  return out;
}

async function main(): Promise<void> {
  const check = process.argv.includes('--check');
  const drift: string[] = [];
  for (const t of targets()) {
    const raw = renderAliases(t.entry);
    if (!raw) continue;
    const config = await resolveConfig(t.output);
    const text = await format(raw, { ...config, filepath: t.output });
    const current = existsSync(t.output) ? readFileSync(t.output, 'utf8') : undefined;
    const rel = relative(ROOT, t.output);
    if (check) {
      if (current !== text) drift.push(rel);
      const entrySource = readFileSync(t.entry, 'utf8');
      if (!entrySource.includes(`from '${specOf(t.output)}'`))
        drift.push(`${relative(ROOT, t.entry)} (no aliases export)`);
    } else if (current !== text) {
      writeFileSync(t.output, text);
      console.log(`wrote ${rel}`);
    }
  }
  if (drift.length) {
    console.error(
      `Kgx aliases out of date (run node tooling/aliases/run.ts):\n  ${drift.join('\n  ')}`,
    );
    process.exit(1);
  }
}

if (import.meta.main) await main();
