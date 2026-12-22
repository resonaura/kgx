/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** Which components of the library some specimen draws, and why the others are not drawn. */

import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Summary } from './report.ts';

const app = resolve(import.meta.dirname, '..');
const read = (path: string): unknown => JSON.parse(readFileSync(resolve(app, path), 'utf8'));

interface Catalogue {
  readonly components: readonly {
    readonly name: string;
    readonly package: string;
    readonly aliases?: readonly string[];
  }[];
}

const catalogued = () =>
  (read('../../bindings/catalogue.json') as Catalogue).components.filter(
    ({ package: owner }) => owner === '@kgx/ui',
  );

/** Reasons, each with the components that it explains. */
const exceptions = () => read('exceptions.json') as Readonly<Record<string, readonly string[]>>;

export function missingComponents(seen: ReadonlySet<string>): string[] {
  const explained = new Set(Object.values(exceptions()).flat());
  return catalogued()
    .filter(({ name, aliases = [] }) => ![name, ...aliases].some((each) => seen.has(each)))
    .map(({ name }) => name)
    .filter((name) => !explained.has(name))
    .sort();
}

export function writeCoverage(seen: ReadonlySet<string>, summary: Summary): void {
  const all = catalogued();
  const drawn = all.filter(({ name, aliases = [] }) =>
    [name, ...aliases].some((each) => seen.has(each)),
  );
  const text = `# Renderer parity

Written by \`pnpm parity\`; do not edit. Scenes are specimens of the Studio gallery at 390 pixels
in dark and at 900 in light, at rest and with their first menu or dialog open. The browser
renderer is the reference. Compared with it are the React Native renderer over react-native-web,
and KGX Native: the engine itself, compiled to WebAssembly, with its own layout, text and shaders.

- Scenes: ${summary.scenes}. The same: ${summary.same}. Known to differ: ${summary.different}. Broken: ${summary.broken}.
- Components of \`@kgx/ui\`: ${all.length}. Drawn by a scene: ${drawn.length}.

Differences are in \`apps/parity/known.json\` and components without a scene in
\`apps/parity/exceptions.json\`. Neither list is a pass.
`;
  writeFileSync(resolve(app, '../../docs/architecture/parity.md'), text);
}
