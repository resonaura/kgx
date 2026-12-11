/* SPDX-License-Identifier: Apache-2.0. */
import { compile, compileUsage, type CompileIO } from './commands/compile.js';
import { cliVersion, create, createUsage, type CreateIO } from './commands/create.js';

const usage = `Usage:
${createUsage}${compileUsage}  kgx --version
  kgx --help
`;

export type CommandIO = CompileIO & CreateIO;

export async function run(args: readonly string[], io: CommandIO): Promise<number> {
  const [command, ...rest] = args;
  if (!command || command === '--help' || command === '-h') {
    io.output(usage);
    return 0;
  }
  if (command === '--version' || command === '-v') {
    io.output(`${cliVersion()}\n`);
    return 0;
  }
  if (command === 'compile') return compile(rest, io);
  if (command === 'create') return create(rest, io);
  throw new Error(`Unknown command "${command}". See kgx --help.`);
}
