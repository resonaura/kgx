/* SPDX-License-Identifier: Apache-2.0. */
// `kgx catalogue`: every component a package exports, read from its TypeScript sources with the
// project's own compiler (TypeScript 7's API), so the catalogue matches what the project checks.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Symbol as TsSymbol } from 'typescript/unstable/sync';
import { ComponentReader } from './component.js';
import { ServiceReader } from './service.js';
import type { AstApi } from './defaults.js';
import { TypeMapper, TypeRegistry, type TypeScriptApi } from './idl.js';
import {
  CATALOGUE_FORMAT,
  type Catalogue,
  type CataloguePackage,
  type ComponentSpec,
  type ServiceSpec,
} from './schema.js';

export interface CatalogueOptions {
  /** Package directories, each with a `package.json` and a `tsconfig.json`. */
  readonly packages: readonly string[];
  /** Where to resolve `typescript` from; the first package by default. */
  readonly projectDir?: string;
}

interface PackageInfo extends CataloguePackage {
  readonly dir: string;
  readonly entry: string;
  readonly tsconfig: string;
  /** The exported interface whose properties are the package's services. */
  readonly services?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The package's TypeScript entry (`exports['.'].types`, then `types`) and service root. */
export function readPackage(dir: string): PackageInfo {
  const root = resolve(dir);
  const manifest: unknown = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  if (!isRecord(manifest) || typeof manifest.name !== 'string')
    throw new Error(`${root}/package.json has no name.`);
  const exports = isRecord(manifest.exports) ? manifest.exports['.'] : undefined;
  const types = isRecord(exports) ? exports.types : manifest.types;
  if (typeof types !== 'string')
    throw new Error(`${manifest.name} names no TypeScript entry (exports["."].types or types).`);
  return {
    dir: root,
    name: manifest.name,
    version: typeof manifest.version === 'string' ? manifest.version : '0.0.0',
    entry: resolve(root, types),
    tsconfig: join(root, 'tsconfig.json'),
    ...(isRecord(manifest.kgx) && typeof manifest.kgx.services === 'string'
      ? { services: manifest.kgx.services }
      : {}),
  };
}

async function importFrom<T>(
  dir: string,
  specifier: string,
  guard: (value: unknown) => value is T,
): Promise<T> {
  const require = createRequire(join(dir, 'package.json'));
  let path: string;
  try {
    path = require.resolve(specifier);
  } catch (cause) {
    throw new Error(`TypeScript 7 is not installed in ${dir}; kgx catalogue needs its API.`, {
      cause,
    });
  }
  const module: unknown = await import(pathToFileURL(path).href);
  if (!guard(module)) throw new Error(`${specifier} in ${dir} is not TypeScript 7's API.`);
  return module;
}

const isSyncApi = (value: unknown): value is TypeScriptApi =>
  isRecord(value) && typeof value.API === 'function' && isRecord(value.SymbolFlags);
const isAst = (value: unknown): value is AstApi =>
  isRecord(value) &&
  isRecord(value.SyntaxKind) &&
  typeof value.isObjectBindingPattern === 'function';

async function loadTypeScript(dir: string): Promise<{ ts: TypeScriptApi; ast: AstApi }> {
  const ts = await importFrom(dir, 'typescript/unstable/sync', isSyncApi);
  const kinds = await importFrom(
    dir,
    'typescript/unstable/ast',
    (value): value is Record<string, unknown> => isRecord(value),
  );
  const is = await importFrom(
    dir,
    'typescript/unstable/ast/is',
    (value): value is Record<string, unknown> => isRecord(value),
  );
  const ast: unknown = { ...kinds, ...is };
  if (!isAst(ast)) throw new Error(`typescript/unstable/ast in ${dir} is not TypeScript 7's AST.`);
  return { ts, ast };
}

/** The symbol an export stands for, through `export { a as b }` and re-exports. */
function target(
  ts: TypeScriptApi,
  checker: { getAliasedSymbol(symbol: TsSymbol): TsSymbol },
  symbol: TsSymbol,
): TsSymbol {
  return symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
}

export async function extractCatalogue(options: CatalogueOptions): Promise<Catalogue> {
  const packages = options.packages.map(readPackage);
  const first = packages[0];
  if (!first) throw new Error('kgx catalogue needs at least one package.');
  const { ts, ast } = await loadTypeScript(options.projectDir ?? first.dir);
  const api = new ts.API({ cwd: options.projectDir ?? first.dir });
  const registry = new TypeRegistry();
  const components = new Map<string, ComponentSpec>();
  const services: ServiceSpec[] = [];
  try {
    for (const info of packages) {
      const snapshot = api.updateSnapshot({ openProject: info.tsconfig });
      try {
        const project = snapshot.getProject(info.tsconfig);
        const file = project?.program.getSourceFile(info.entry);
        if (!project || !file) throw new Error(`${info.entry} is not in ${info.tsconfig}.`);
        const checker = project.checker;
        const moduleSymbol = checker.getSymbolAtLocation(file);
        if (!moduleSymbol) throw new Error(`${info.entry} is not a module.`);
        const mapper = new TypeMapper(ts, ast, project, registry);
        const reader = new ComponentReader(ts, ast, project, mapper);
        if (info.services) {
          const root = checker
            .getExportsOfModule(moduleSymbol)
            .find((symbol) => symbol.name === info.services);
          if (!root)
            throw new Error(`${info.name} does not export its service root ${info.services}.`);
          services.push(
            ...new ServiceReader(ts, project, mapper).read(info.name, target(ts, checker, root)),
          );
        }
        const names = new Map<string, { symbol: TsSymbol; names: string[] }>();
        for (const exported of checker.getExportsOfModule(moduleSymbol)) {
          if (!/^[A-Z]/.test(exported.name)) continue;
          const symbol = target(ts, checker, exported);
          const declaration = symbol.valueDeclaration;
          if (!declaration) continue;
          const key = `${declaration.path}#${declaration.index}`;
          const entry = names.get(key) ?? { symbol, names: [] };
          entry.names.push(exported.name);
          names.set(key, entry);
        }
        for (const { symbol, names: exportedAs } of names.values()) {
          const signature = reader.componentSignature(symbol);
          if (!signature) continue;
          // The declaration's own name when it is exported; other names are aliases.
          const sorted = [...exportedAs].sort((a, b) => a.localeCompare(b));
          const name = exportedAs.includes(symbol.name) ? symbol.name : (sorted[0] ?? symbol.name);
          if (components.has(name)) continue;
          const spec = reader.read(name, info.name, symbol, signature);
          components.set(name, { ...spec, aliases: sorted.filter((alias) => alias !== name) });
        }
      } finally {
        snapshot.dispose();
      }
    }
  } finally {
    api.close();
  }
  return {
    format: CATALOGUE_FORMAT,
    packages: packages.map(({ name, version }) => ({ name, version })),
    components: [...components.values()].sort((a, b) => a.name.localeCompare(b.name)),
    services,
    types: registry.sorted(),
  };
}
