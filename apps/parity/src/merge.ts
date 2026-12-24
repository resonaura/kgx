/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** Reports of machines that shared the work, read as the one run that they are together. */

import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Drawn, Result } from './types.ts';

/** What one part leaves for the others. */
export interface Report {
  readonly results: readonly Result[];
  readonly drawn: Drawn;
}

/** The reports as one. A part that is missing or there twice would pass for a whole run. */
export function joinReports(reports: readonly Report[]): Report {
  const total = reports[0]?.drawn.part[1];
  if (total === undefined) throw new Error('No reports to merge');
  const left = new Set(Array.from({ length: total }, (_, index) => index + 1));
  for (const { part } of reports.map(({ drawn }) => drawn))
    if (part[1] !== total || !left.delete(part[0]))
      throw new Error(`Part ${part.join('/')} is there twice, or is of another run`);
  if (left.size > 0) throw new Error(`No report of part ${[...left].join(', ')} of ${total}`);
  const all = (pick: (drawn: Drawn) => readonly string[]) => [
    ...new Set(reports.flatMap(({ drawn }) => pick(drawn))),
  ];
  return {
    results: reports.flatMap(({ results }) => results),
    drawn: {
      part: [1, 1],
      components: all(({ components }) => components),
      doubled: all(({ doubled }) => doubled),
    },
  };
}

/** Every `report.json` in the folder and below it. */
export const readReports = (folder: string): Report[] =>
  readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('report.json'))
    .sort()
    .map((file) => JSON.parse(readFileSync(resolve(folder, file), 'utf8')) as Report);
