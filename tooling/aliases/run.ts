/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

// Guards K5.3 independence: public entries under `packages/` must export `Kgx*` / `KGX_*`
// API names and zero `Haus*` / `HAUS_*` / `useHaus*` / `createHaus*` legacy compatibility twins.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

type Kind = 'type' | 'value';
type Exports = Map<string, Kind>;

const ROOT = resolve(import.meta.dirname, '../..');

const isLegacyHausExport = (name: string): boolean =>
  /^(?:use|create|parse|evaluate)?(Haus|HAUS_)(?=[A-Z])/.test(name);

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
    const kind: Kind = m[1] === 'interface' || m[1] === 'type' ? 'type' : 'value';
    if (local.get(m[2]!) === 'value') continue;
    local.set(m[2]!, kind);
    out.set(m[2]!, kind);
  }
  const declared = new Map<string, Kind>();
  for (const m of source.matchAll(
    /^(?:declare\s+)?(interface|type|const|let|function|class|enum)\s+([A-Za-z_$][\w$]*)/gm,
  )) {
    if (declared.get(m[2]!) === 'value') continue;
    declared.set(m[2]!, m[1] === 'interface' || m[1] === 'type' ? 'type' : 'value');
  }
  for (const m of source.matchAll(STAR)) {
    const target = resolveModule(file, m[2]!);
    if (!target) continue;
    for (const [name, kind] of moduleExports(target, seen)) {
      if (name !== 'default' && !out.has(name)) out.set(name, m[1] ? 'type' : kind);
    }
  }
  for (const m of source.matchAll(NAMED)) {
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
      if (m[3] && !target) continue;
      out.set(alias ?? name!, kind);
    }
  }
  cache.set(file, out);
  return out;
}

export interface PublicTarget {
  readonly pkg: string;
  readonly entry: string;
}

/** Public entries (package.json `exports[*].types`) of every workspace package under packages/. */
export function targets(): PublicTarget[] {
  const out: PublicTarget[] = [];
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
        if (!types || !/\.tsx?$/.test(types)) continue;
        out.push({ pkg: pkg.name, entry: join(groupDir, name, types) });
      }
    }
  }
  return out;
}

export function findLegacyHausExports(): string[] {
  const bad: string[] = [];
  for (const t of targets()) {
    for (const name of moduleExports(t.entry).keys()) {
      if (isLegacyHausExport(name)) {
        bad.push(`${t.pkg} (${relative(ROOT, t.entry)}): ${name}`);
      }
    }
  }
  return bad.sort();
}

function main(): void {
  const bad = findLegacyHausExports();
  if (bad.length > 0) {
    console.error(`Legacy Haus exports found in public entries (K5.3):\n  ${bad.join('\n  ')}`);
    process.exit(1);
  }
  console.log(`public exports ok: ${targets().length} entries checked`);
}

if (import.meta.main) main();
