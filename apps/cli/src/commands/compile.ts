/* SPDX-License-Identifier: Apache-2.0. */
import { extname } from 'node:path';
import { parseArgs } from 'node:util';

export const compileUsage = `  kgx compile <file|-> [--format css|scss] [--strict]
      Compile CSS or inline SCSS to JSON on stdout; diagnostics go to stderr. For stdin (-),
      give --format. --strict exits with status 1 on any diagnostic.
`;

export interface CompileIO {
  readonly input: (path: string) => string;
  readonly output: (text: string) => void;
  readonly diagnostics: (text: string) => void;
}

export async function compile(args: readonly string[], io: CompileIO): Promise<number> {
  const { values, positionals } = parseArgs({
    args: [...args],
    options: {
      format: { type: 'string' },
      strict: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
    allowPositionals: true,
  });
  if (values.help) {
    io.output(`Usage:\n${compileUsage}`);
    return 0;
  }
  const [input] = positionals;
  if (positionals.length !== 1 || input === undefined) {
    throw new Error('compile requires exactly one input file or -.');
  }

  const format = values.format ?? extname(input).slice(1).toLowerCase();
  if (format !== 'css' && format !== 'scss') {
    throw new Error('Specify --format css or --format scss for this input.');
  }

  const source = io.input(input);
  const { compileStylesheet } = await import('@kgx/compiler/stylesheet');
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
