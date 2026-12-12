/* SPDX-License-Identifier: Apache-2.0. */
import { add, addUsage } from './commands/add.js';
import { catalogue, catalogueUsage } from './commands/catalogue.js';
import { check, checkUsage } from './commands/check.js';
import { compile, compileUsage, type CompileIO } from './commands/compile.js';
import { cliVersion, create, createUsage, type CreateIO } from './commands/create.js';
import { init, initUsage } from './commands/init.js';
import { platform, platformUsage } from './commands/platform.js';

const usage = `Usage:
${createUsage}${platformUsage}${initUsage}${addUsage}${checkUsage}${compileUsage}${catalogueUsage}  kgx --version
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
  if (command === 'check') return check(rest, io);
  if (command === 'catalogue') return catalogue(rest, io);
  if (command === 'compile') return compile(rest, io);
  if (command === 'create') return create(rest, io);
  if (command === 'platform') return platform(rest, io);
  if (command === 'init') return init(rest, io);
  if (command === 'add') return add(rest, io);
  throw new Error(`Unknown command "${command}". See kgx --help.`);
}
