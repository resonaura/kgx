/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 *
 * Checks the `kgx create` templates end to end: creates each one in a temporary directory with
 * the CLI from source, installs it from the registries, and runs its `build` script (or
 * `typecheck` where it has no build). Needs the network; not part of `pnpm check`.
 * `--workspace` installs the workspace's own packages as built (`pnpm build`) instead of a
 * release: every package packed as it would publish, `@kgx/native` with the locally built
 * engine inside. That checks a template before its KGX changes are released.
 *
 *   pnpm templates:check                          # every template, latest KGX release
 *   pnpm templates:check --kgx-version 0.1.0-alpha.2 --template web --keep
 *   pnpm templates:check --workspace --template desktop
 */

import { execFile, execFileSync } from 'node:child_process';
import {
  appendFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs, promisify } from 'node:util';
import { TEMPLATES, isTemplateName } from '../../apps/cli/src/scaffold/template.ts';
import { packageDirs } from '../release/manifests.ts';

const ROOT = new URL('../../', import.meta.url).pathname;
const REGISTRY = 'https://npm.rsnra.com/';
const CLI = [
  '--conditions=development',
  '--import',
  join(ROOT, 'tooling/node/ts-resolve.ts'),
  join(ROOT, 'apps/cli/src/bin.ts'),
];

function sh(command: string, args: readonly string[], cwd: string): string {
  return execFileSync(command, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

const run = promisify(execFile);

/** Templates that are checked at once: most of their time is one process that waits. */
const LANES = 3;

const NATIVE = join(ROOT, 'crates/engine/packages/native');
const ENGINE_REACT = join(ROOT, 'crates/engine/packages/react');

function pack(dir: string, packs: string): { name: string; filename: string } {
  return JSON.parse(sh('pnpm', ['pack', '--json', '--pack-destination', packs], dir)) as {
    name: string;
    filename: string;
  };
}

/**
 * `@kgx/native` as an installed copy would look, with the locally built engine beside its loader
 * (releases ship it in a platform package instead). The browser build is left out.
 */
function stageNative(packs: string): string {
  const stage = join(packs, 'native');
  const manifest = JSON.parse(readFileSync(join(NATIVE, 'package.json'), 'utf8')) as {
    files: string[];
    dependencies?: Record<string, string>;
  };
  const addons = readdirSync(NATIVE).filter((file) => file.endsWith('.node'));
  if (!addons.length) throw new Error('Build the engine first: no .node addon in @kgx/native.');
  manifest.files = [...manifest.files.filter((file) => file !== 'wasm'), ...addons];
  // The staged copy sits outside the workspace, so rewrite `workspace:` ranges; overrides replace them.
  if (manifest.dependencies) {
    for (const [dep, range] of Object.entries(manifest.dependencies)) {
      if (range.startsWith('workspace:')) manifest.dependencies[dep] = '*';
    }
  }
  // Notices the release copies in (LICENSE-RUNTIME-APACHE) are absent locally.
  for (const file of manifest.files.filter((name) => existsSync(join(NATIVE, name)))) {
    cpSync(join(NATIVE, file), join(stage, file), { recursive: true });
  }
  writeFileSync(join(stage, 'package.json'), JSON.stringify(manifest, null, 2));
  return stage;
}

/** pnpm overrides that point every `@kgx` package at the workspace. */
function workspaceOverrides(packs: string): string {
  mkdirSync(packs, { recursive: true });
  const dirs = packageDirs().filter((dir) => !dir.endsWith('/apps/cli'));
  const lines = [...dirs, ENGINE_REACT, stageNative(packs)].map((dir) => {
    const packed = pack(dir, packs);
    return `  '${packed.name}': ${JSON.stringify(`file:${packed.filename}`)}`;
  });
  return `overrides:\n${lines.join('\n')}\n`;
}

async function main(): Promise<number> {
  const { values } = parseArgs({
    options: {
      'kgx-version': { type: 'string' },
      template: { type: 'string', multiple: true },
      keep: { type: 'boolean' },
      workspace: { type: 'boolean' },
    },
  });
  const version = values.workspace
    ? '0.0.0-workspace'
    : (values['kgx-version'] ??
      sh('pnpm', ['view', '@kgx/ui@latest', 'version', `--registry=${REGISTRY}`], ROOT).trim());
  const templates = values.template ?? Object.keys(TEMPLATES);
  const work = mkdtempSync(join(tmpdir(), 'kgx-templates-'));
  const overrides = values.workspace ? workspaceOverrides(join(work, 'packs')) : undefined;
  const source = values.workspace ? 'the workspace' : `KazumiGX ${version}`;
  let failures = 0;
  const check = async (template: string): Promise<void> => {
    if (!isTemplateName(template)) throw new Error(`Unknown template "${template}".`);
    const dir = join(work, template);
    const options = { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 } as const;
    try {
      await run(
        process.execPath,
        [...CLI, 'create', dir, '-t', template, '--kgx-version', version],
        { ...options, cwd: work },
      );
      if (overrides) appendFileSync(join(dir, 'pnpm-workspace.yaml'), overrides);
      await run('pnpm', ['install'], { ...options, cwd: dir });
      const manifest = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as {
        scripts?: Record<string, string>;
      };
      const script = manifest.scripts?.build ? 'build' : 'typecheck';
      await run('pnpm', ['run', script], { ...options, cwd: dir });
      console.log(`ok   ${template}: install, ${script} (${source})`);
    } catch (error) {
      failures += 1;
      const output = error as { stdout?: string; stderr?: string; message?: string };
      console.error(
        `FAIL ${template}\n${output.stdout ?? ''}${output.stderr || output.message || ''}`,
      );
    }
  };
  const waiting = [...templates];
  const lane = async (): Promise<void> => {
    for (let next = waiting.shift(); next !== undefined; next = waiting.shift()) await check(next);
  };
  await Promise.all(Array.from({ length: LANES }, lane));
  if (values.keep) console.log(`kept ${work}`);
  else rmSync(work, { recursive: true, force: true });
  return failures === 0 ? 0 : 1;
}

process.exit(await main());
