/* SPDX-License-Identifier: GPL-3.0-or-later. */
import { extname } from 'node:path';
import { parseArgs } from 'node:util';
import { installAlias } from './alias.js';

const usage = `Usage:
  kazumigx compile <file|-> [--format css|scss] [--strict]
  kazumigx alias install
  kazumigx --help

Compile CSS or inline SCSS to JSON on stdout. Diagnostics go to stderr.
For stdin (-), specify --format. --strict exits with status 1 on any diagnostic.
`;

interface CommandIO {
  readonly input: (path: string) => string;
  readonly output: (text: string) => void;
  readonly diagnostics: (text: string) => void;
}

export async function run(args: string[], io: CommandIO): Promise<number> {
  const [command, ...rest] = args;
  if (!command || command === '--help' || command === '-h') {
    io.output(usage);
    return 0;
  }
  if (command === 'alias' && rest.length === 1 && rest[0] === 'install') {
    io.output(`Added kgx at ${installAlias()}\n`);
    return 0;
  }
  if (command !== 'compile') throw new Error('Unknown command. See kazumigx --help.');

  const { values, positionals } = parseArgs({
    args: rest,
    options: {
      format: { type: 'string' },
      strict: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
    allowPositionals: true,
  });
  if (values.help) {
    io.output(usage);
    return 0;
  }
  const [input] = positionals;
  if (positionals.length !== 1) throw new Error('compile requires exactly one input file or -.');

  const format = values.format ?? extname(input).slice(1).toLowerCase();
  if (format !== 'css' && format !== 'scss') {
    throw new Error('Specify --format css or --format scss for this input.');
  }

  const source = io.input(input);
  const { compileStylesheet } = await import('@kazumigx/compiler/stylesheet');
  const { rules, diagnostics } = compileStylesheet(source, format);
  for (const diagnostic of diagnostics) {
    const location = diagnostic.location;
    const filename = location?.source === 'expanded-css' ? `${input} (expanded CSS)` : input;
    const where = location ? `${filename}:${location.line}:${location.column}` : filename;
    io.diagnostics(`${where} [${diagnostic.code}] ${diagnostic.message}\n`);
  }
  if (
    diagnostics.some(({ code }) => code === 'syntax-error') ||
    (values.strict && diagnostics.length)
  ) {
    return 1;
  }
  io.output(`${JSON.stringify({ rules }, null, 2)}\n`);
  return 0;
}
