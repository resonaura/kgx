/* SPDX-License-Identifier: Apache-2.0. */
import { relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { parseTarget } from '@kgx/app';
import type { Diagnostic } from '@kgx/app/check';
import type { CreateIO } from './create.js';

export const checkUsage = `  kgx check [--dir <dir>] [--target <os[/engine]>]... [--src <dir>]... [--project <tsconfig>]
      Check platform files (camera.macos.ts, camera.windows.legacy.ts, ...): each must satisfy its
      base file, and the project must typecheck as every target resolves imports. Targets default
      to one per platform suffix in use; sources default to app/ and src/.
`;

function describe(diagnostic: Diagnostic): string {
  const where = diagnostic.file
    ? `${diagnostic.file}${diagnostic.line === undefined ? '' : `:${diagnostic.line}`}: `
    : '';
  return `${where}${diagnostic.message.split('\n').join('\n      ')}`;
}

export async function check(args: readonly string[], io: CreateIO): Promise<number> {
  const { values } = parseArgs({
    args: [...args],
    options: {
      dir: { type: 'string' },
      target: { type: 'string', multiple: true },
      src: { type: 'string', multiple: true },
      project: { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
    strict: true,
  });
  if (values.help) {
    io.output(`Usage:\n${checkUsage}`);
    return 0;
  }
  const projectDir = resolve(io.cwd, values.dir ?? '.');
  const targets = values.target?.map(parseTarget);
  const { checkPlatformFiles } = await import('@kgx/app/check');
  const report = checkPlatformFiles({
    projectDir,
    ...(values.src ? { directories: values.src } : {}),
    ...(targets ? { targets } : {}),
    ...(values.project ? { tsconfig: values.project } : {}),
  });
  if (report.files.length === 0) {
    io.output('No platform files to check.\n');
    return 0;
  }
  const withBase = report.files.filter((file) => file.base !== undefined).length;
  io.output(`${report.files.length} platform files, ${withBase} with a base file.\n`);
  for (const step of report.steps) {
    const count = step.diagnostics.length;
    io.output(
      `${step.name}: ${count === 0 ? 'ok' : `${count} ${count === 1 ? 'error' : 'errors'}`}\n`,
    );
    for (const diagnostic of step.diagnostics) io.output(`  ${describe(diagnostic)}\n`);
  }
  for (const file of report.files) {
    if (!file.base) {
      io.output(
        `  note: ${relative(projectDir, file.file)} has no base file; only its own platform can import it.\n`,
      );
    }
  }
  return report.ok ? 0 : 1;
}
