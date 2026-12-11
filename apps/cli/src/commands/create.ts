/* SPDX-License-Identifier: Apache-2.0. */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import {
  TEMPLATES,
  collisions,
  isTemplateName,
  planTemplate,
  writePlan,
} from '../scaffold/template.js';

const templateList = Object.entries(TEMPLATES)
  .map(([name, { summary }]) => `        ${name.padEnd(8)}${summary}`)
  .join('\n');

export const createUsage = `  kgx create <dir> [--template <name>] [--name <package>] [--dry-run] [--force]
      Create a KazumiGX project in <dir>. Templates (default web):
${templateList}
      --name sets the package name (default: the directory name). --dry-run lists the files
      without writing. --force allows a directory that is not empty; existing files are never
      overwritten. --kgx-version pins another KazumiGX release than this CLI's own.
`;

export interface CreateIO {
  readonly cwd: string;
  /** `npm_config_user_agent`, which names the package manager that started the CLI. */
  readonly userAgent: string | undefined;
  readonly output: (text: string) => void;
}

/** npm's package name rules: lowercase, URL-safe, optionally scoped, at most 214 characters. */
const PACKAGE_NAME = /^(?:@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/;

/** The version of this CLI; every `@kgx/*` dependency of a new project is pinned to it. */
export function cliVersion(): string {
  const manifest: unknown = JSON.parse(
    readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
  );
  const version = (manifest as { readonly version?: unknown }).version;
  if (typeof version !== 'string') throw new Error('The kgx CLI manifest has no version.');
  return version;
}

function packageManager(userAgent: string | undefined): 'pnpm' | 'npm' | 'yarn' | 'bun' {
  const name = userAgent?.split('/')[0];
  return name === 'pnpm' || name === 'yarn' || name === 'bun' ? name : 'npm';
}

function nextSteps(
  dir: string,
  manager: ReturnType<typeof packageManager>,
  script: string,
): string {
  const run = manager === 'npm' ? 'npm run' : manager;
  const cd = dir === '.' ? '' : `  cd ${dir.includes(' ') ? JSON.stringify(dir) : dir}\n`;
  return `\nNext:\n${cd}  ${manager} install\n  ${run} ${script}\n`;
}

export function create(args: readonly string[], io: CreateIO): number {
  const { values, positionals } = parseArgs({
    args: [...args],
    options: {
      template: { type: 'string', short: 't', default: 'web' },
      name: { type: 'string' },
      'kgx-version': { type: 'string' },
      'dry-run': { type: 'boolean' },
      force: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
    allowPositionals: true,
  });
  if (values.help) {
    io.output(`Usage:\n${createUsage}`);
    return 0;
  }
  const [dir] = positionals;
  if (positionals.length !== 1 || dir === undefined) {
    throw new Error('create requires exactly one target directory.');
  }
  const template = values.template;
  if (!isTemplateName(template)) {
    throw new Error(
      `Unknown template "${template}". Choose one of: ${Object.keys(TEMPLATES).join(', ')}.`,
    );
  }

  const target = resolve(io.cwd, dir);
  const name = values.name ?? basename(target);
  if (name.length > 214 || !PACKAGE_NAME.test(name)) {
    throw new Error(`"${name}" is not a valid package name; pass --name <package>.`);
  }
  const kgxVersion = values['kgx-version'] ?? cliVersion();
  if (kgxVersion === '0.0.0') {
    throw new Error('This kgx is an unreleased build; pass --kgx-version <released version>.');
  }

  if (existsSync(target)) {
    if (!statSync(target).isDirectory()) throw new Error(`${dir} exists and is not a directory.`);
    if (readdirSync(target).length && !values.force) {
      throw new Error(`${dir} is not empty; pass --force to add the project beside its files.`);
    }
  }
  const plan = planTemplate(template, { name, kgxVersion });
  const taken = existsSync(target) ? collisions(target, plan) : [];
  if (taken.length) throw new Error(`Refusing to overwrite: ${taken.join(', ')}`);

  const shown = relative(io.cwd, target) || '.';
  if (values['dry-run']) {
    io.output(`Would create ${name} (${template}, KazumiGX ${kgxVersion}) in ${shown}:\n`);
    for (const { path } of plan) io.output(`  ${path}\n`);
    return 0;
  }
  writePlan(target, plan);
  io.output(`Created ${name} (${template}, KazumiGX ${kgxVersion}) in ${shown}.\n`);
  io.output(nextSteps(shown, packageManager(io.userAgent), TEMPLATES[template].start));
  return 0;
}
