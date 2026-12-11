/* SPDX-License-Identifier: Apache-2.0. */
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

/** One TypeScript diagnostic; `file` is relative to the project when TypeScript names one. */
export interface Diagnostic {
  readonly file?: string;
  readonly line?: number;
  readonly column?: number;
  readonly code: string;
  readonly message: string;
}

/** The project's own TypeScript compiler, so checks use the version the project builds with. */
export function findTypeScript(projectDir: string): string {
  const require = createRequire(join(projectDir, 'package.json'));
  let manifest: string;
  try {
    manifest = require.resolve('typescript/package.json');
  } catch (cause) {
    throw new Error(`TypeScript is not installed in ${projectDir}; install it to run kgx check.`, {
      cause,
    });
  }
  return join(dirname(manifest), 'bin', 'tsc');
}

const LOCATED = /^(.+?)\((\d+),(\d+)\): error (TS\d+): (.*)$/;
const GLOBAL = /^error (TS\d+): (.*)$/;

/** Parses `tsc --pretty false` output; indented lines continue the diagnostic before them. */
export function parseDiagnostics(output: string): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  for (const line of output.split(/\r?\n/)) {
    const located = LOCATED.exec(line);
    const global = located ? null : GLOBAL.exec(line);
    if (located) {
      const [, file = '', row = '0', column = '0', code = '', message = ''] = located;
      diagnostics.push({ file, line: Number(row), column: Number(column), code, message });
    } else if (global) {
      const [, code = '', message = ''] = global;
      diagnostics.push({ code, message });
    } else if (/^\s+\S/.test(line) && diagnostics.length > 0) {
      const last = diagnostics.pop();
      if (last) diagnostics.push({ ...last, message: `${last.message}\n${line.trimEnd()}` });
    }
  }
  return diagnostics;
}

/** Runs `tsc -p <config>` in the project and returns its diagnostics. */
export function runTypeScript(tsc: string, projectDir: string, config: string): Diagnostic[] {
  const result = spawnSync(process.execPath, [tsc, '-p', config, '--pretty', 'false'], {
    cwd: projectDir,
    // TypeScript 7 (Go) takes its working directory from $PWD when that names the same directory
    // by another path (macOS /var is /private/var), and prints paths relative to it.
    env: { ...process.env, PWD: projectDir },
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  const output = `${result.stdout}${result.stderr}`;
  const diagnostics = parseDiagnostics(output);
  if (result.status !== 0 && diagnostics.length === 0) {
    return [{ code: 'tsc', message: output.trim() || `tsc exited with status ${result.status}` }];
  }
  return diagnostics;
}
