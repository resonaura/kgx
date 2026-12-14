/* SPDX-License-Identifier: Apache-2.0. */
// Generate a static registry, then make one script with no runtime package resolution.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ServiceEntry } from '../src/services.js';

interface Component {
  readonly name: string;
  readonly package: string;
}
function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function named(value: unknown): value is Record<string, unknown> & { readonly name: string } {
  return record(value) && typeof value.name === 'string';
}
function component(value: unknown): value is Component {
  return (
    named(value) &&
    record(value) &&
    typeof value.package === 'string' &&
    /^[A-Za-z_$][\w$]*$/.test(value.name)
  );
}
function service(value: unknown): value is ServiceEntry {
  if (!named(value) || !record(value)) return false;
  return (
    Array.isArray(value.properties) &&
    value.properties.every(named) &&
    Array.isArray(value.methods) &&
    value.methods.every(named) &&
    Array.isArray(value.subscriptions) &&
    value.subscriptions.every(
      (sub: unknown) => named(sub) && record(sub) && typeof sub.awaited === 'boolean',
    )
  );
}

const root = fileURLToPath(new URL('../../../../', import.meta.url));
const pkg = fileURLToPath(new URL('../', import.meta.url));
const bytes = readFileSync(join(root, 'bindings/catalogue.json'));
const raw: unknown = JSON.parse(bytes.toString('utf8'));
if (
  !record(raw) ||
  raw.format !== 1 ||
  !Array.isArray(raw.components) ||
  !raw.components.every(component) ||
  !Array.isArray(raw.services) ||
  !raw.services.every(service)
)
  throw new Error('The runtime requires a format-1 catalogue with components and services');
const packages = new Map([
  ['@kgx/ui', 'ui'],
  ['@kgx/charts', 'charts'],
  ['@kgx/terminal', 'terminal'],
]);
const names = new Set<string>();
for (const entry of raw.components) {
  if (!packages.has(entry.package))
    throw new Error(`No runtime component package ${entry.package}`);
  if (names.has(entry.name)) throw new Error(`Duplicate catalogue name ${entry.name}`);
  names.add(entry.name);
}
const manifest: unknown = JSON.parse(readFileSync(join(pkg, 'package.json'), 'utf8'));
if (!record(manifest) || typeof manifest.version !== 'string')
  throw new Error('Missing runtime version');
const metadata = {
  version: manifest.version,
  catalogue: createHash('sha256').update(bytes).digest('hex'),
  components: [...names],
  services: raw.services.map((entry) => ({
    name: entry.name,
    properties: entry.properties.map(({ name }) => ({ name })),
    methods: entry.methods.map(({ name }) => ({ name })),
    subscriptions: entry.subscriptions.map(({ name, awaited }) => ({ name, awaited })),
  })),
};
const dist = join(pkg, 'dist');
mkdirSync(dist, { recursive: true });
const directory = mkdtempSync(join(dist, '.bundle-'));
try {
  const entry = join(directory, 'entry.ts');
  writeFileSync(
    entry,
    [
      '/* SPDX-License-Identifier: Apache-2.0. */',
      `import { catalogueBundle } from '../../src/bundle/runtime.ts';`,
      ...[...packages].map(([name, alias]) => `import * as ${alias} from ${JSON.stringify(name)};`),
      `const components = {${raw.components.map((entry) => `${JSON.stringify(entry.name)}: ${packages.get(entry.package)}.${entry.name}`).join(',')}};`,
      `const api = catalogueBundle(${JSON.stringify(metadata)}, components);`,
      `Reflect.set(globalThis, 'KazumiGXRuntime', api);`,
    ].join('\n'),
  );
  execFileSync(
    'bun',
    [
      'build',
      entry,
      '--target',
      'browser',
      '--format',
      'iife',
      '--conditions',
      'kgx-vm',
      '--outfile',
      join(directory, 'runtime.bundle.js'),
    ],
    { cwd: pkg, stdio: 'inherit', timeout: 60_000 },
  );
  const artifact = join(directory, 'runtime.bundle.js');
  writeFileSync(
    artifact,
    '/* SPDX-License-Identifier: Apache-2.0. */\nglobalThis.window ??= globalThis; globalThis.self ??= globalThis;\n' +
      readFileSync(artifact, 'utf8'),
  );
  writeFileSync(join(directory, 'runtime.bundle.json'), `${JSON.stringify(metadata, null, 2)}\n`);
  renameSync(join(directory, 'runtime.bundle.js'), join(dist, 'runtime.bundle.js'));
  renameSync(join(directory, 'runtime.bundle.json'), join(dist, 'runtime.bundle.json'));
  console.log(
    `Built ${metadata.components.length} components and ${metadata.services.length} services; catalogue ${metadata.catalogue}`,
  );
} finally {
  rmSync(directory, { recursive: true, force: true });
}
