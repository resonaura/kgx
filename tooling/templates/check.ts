/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 *
 * Checks the `kgx create` templates end to end: creates each one in a temporary directory with
 * the CLI from source, installs it from the registries, and runs its `build` script (or
 * `typecheck` where it has no build). Needs the network; not part of `pnpm check`.
 *
 *   pnpm templates:check                          # every template, latest KGX release
 *   pnpm templates:check --kgx-version 0.1.0-alpha.2 --template web --keep
 */

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { TEMPLATES, isTemplateName } from '../../apps/cli/src/scaffold/template.ts';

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

function main(): number {
  const { values } = parseArgs({
    options: {
      'kgx-version': { type: 'string' },
      template: { type: 'string', multiple: true },
      keep: { type: 'boolean' },
    },
  });
  const version =
    values['kgx-version'] ??
    sh('pnpm', ['view', '@kgx/ui@latest', 'version', `--registry=${REGISTRY}`], ROOT).trim();
  const templates = values.template ?? Object.keys(TEMPLATES);
  const work = mkdtempSync(join(tmpdir(), 'kgx-templates-'));
  let failures = 0;
  for (const template of templates) {
    if (!isTemplateName(template)) throw new Error(`Unknown template "${template}".`);
    const dir = join(work, template);
    try {
      sh(process.execPath, [...CLI, 'create', dir, '-t', template, '--kgx-version', version], work);
      sh('pnpm', ['install'], dir);
      const manifest = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as {
        scripts?: Record<string, string>;
      };
      const script = manifest.scripts?.build ? 'build' : 'typecheck';
      sh('pnpm', ['run', script], dir);
      console.log(`ok   ${template}: install, ${script} (KazumiGX ${version})`);
    } catch (error) {
      failures += 1;
      const output = error as { stdout?: string; stderr?: string; message?: string };
      console.error(
        `FAIL ${template}\n${output.stdout ?? ''}${output.stderr ?? output.message ?? ''}`,
      );
    }
  }
  if (values.keep) console.log(`kept ${work}`);
  else rmSync(work, { recursive: true, force: true });
  return failures === 0 ? 0 : 1;
}

process.exit(main());
