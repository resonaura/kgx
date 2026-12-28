/* SPDX-License-Identifier: Apache-2.0. */
import { readFile, writeFile } from 'node:fs/promises';
import { relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import type { CreateIO } from './create.js';

export const catalogueUsage = `  kgx catalogue [--package <dir>]... [--out <file>] [--coverage <file>] [--check]
      Describe every component the packages export, from their TypeScript sources, for
      bindings in other languages: props, events, slots and ref methods, and a report of what
      only TypeScript can set. --check fails when the files differ from the sources.
`;

async function current(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, 'utf8');
  } catch (error) {
    if (error instanceof Error && Reflect.get(error, 'code') === 'ENOENT') return undefined;
    throw error;
  }
}

/** The first line that is not the same, so that a report from another machine says what changed. */
function firstDifference(kept: string, made: string): string | undefined {
  if (kept === made) return undefined;
  const [before, after] = [kept.split('\n'), made.split('\n')];
  const line = after.findIndex((text, index) => text !== before[index]);
  const at = line === -1 ? after.length : line;
  const shown = (text: string | undefined) => (text ?? 'nothing').trim().slice(0, 120);
  // The names above it say which component or type the line belongs to.
  const owner = after.slice(0, at + 1).findLast((text) => /^ {4,6}"(name|[A-Z]\w*)":/.test(text));
  return `line ${at + 1}: ${shown(before[at])} is now ${shown(after[at])}${owner ? `, in ${shown(owner)}` : ''}`;
}

export async function catalogue(args: readonly string[], io: CreateIO): Promise<number> {
  const { values } = parseArgs({
    args: [...args],
    options: {
      package: { type: 'string', multiple: true },
      out: { type: 'string' },
      coverage: { type: 'string' },
      check: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
    strict: true,
  });
  if (values.help) {
    io.output(`Usage:\n${catalogueUsage}`);
    return 0;
  }
  if (values.check && !values.out && !values.coverage)
    throw new Error('kgx catalogue --check needs --out or --coverage to compare.');
  const { extractCatalogue } = await import('../catalogue/extract.js');
  const { coverageReport } = await import('../catalogue/coverage.js');
  const packages = (values.package ?? ['.']).map((dir) => resolve(io.cwd, dir));
  const result = await extractCatalogue({ packages, projectDir: io.cwd });
  const files: [string, string][] = [];
  const json = `${JSON.stringify(result, null, 2)}\n`;
  if (values.out) files.push([resolve(io.cwd, values.out), json]);
  else if (!values.check) io.output(json);
  if (values.coverage) files.push([resolve(io.cwd, values.coverage), coverageReport(result)]);
  if (values.check) {
    const stale = [];
    for (const [path, text] of files) {
      const place = firstDifference((await current(path)) ?? '', text);
      if (place) stale.push(`${relative(io.cwd, path)} (${place})`);
    }
    if (stale.length > 0) {
      io.output(`Out of date with the sources: ${stale.join(', ')}. Run kgx catalogue.\n`);
      return 1;
    }
    io.output(`Catalogue up to date: ${result.components.length} components.\n`);
    return 0;
  }
  for (const [path, text] of files) await writeFile(path, text);
  const usable = result.components.filter((component) => component.available).length;
  if (values.out)
    io.output(`${result.components.length} components (${usable} usable from other languages).\n`);
  return 0;
}
