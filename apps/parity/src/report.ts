/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { writeFileSync } from 'node:fs';
import { ENGINE_LIMITS, LIMITS, passes } from './compare.ts';
import type { Difference, Drawn, Known, Result } from './types.ts';

/** A name for files and for `known.json`. */
export const sceneName = ({
  renderer,
  id,
  width,
  mode,
  state,
}: Omit<Result, 'difference' | 'error'>) =>
  [id.replaceAll(/[^a-zA-Z0-9]+/g, '-'), renderer, width, mode, state !== 'rest' && state]
    .filter(Boolean)
    .join('.');

const limitsOf = ({ renderer }: Result) => (renderer === 'native' ? ENGINE_LIMITS : LIMITS);

/** Two runs of one scene differ a little. Worse than known means worse than that. */
const worse = (known: Difference): Difference => ({
  pixels: known.pixels + 0.003,
  height: known.height + 0.5,
  text: known.text + 0.5,
  semantics: known.semantics,
});

export interface Summary {
  readonly scenes: number;
  readonly same: number;
  readonly different: number;
  readonly broken: number;
}

export interface Outcome {
  readonly failed: boolean;
  readonly summary: Summary;
  readonly lines: readonly string[];
  /** What `known.json` would hold after this run. */
  readonly next: Readonly<Record<string, Known>>;
}

const describe = ({ pixels, height, text, semantics }: Difference) =>
  `pixels ${(pixels * 100).toFixed(1)}%, height ${height}, text ${text}, semantics ${semantics}`;

/**
 * Sorts results into the same, the known to differ, and the ones that fail the run. A scene that
 * differs `atRest` differs in the same way and for the same reason under any other condition.
 */
export function report(
  results: readonly Result[],
  known: Readonly<Record<string, Known>>,
  write?: { readonly file: string; readonly drawn: Drawn },
  atRest: Readonly<Record<string, Known>> = {},
): Outcome {
  const next: Record<string, Known> = {};
  const lines: string[] = [];
  let same = 0;
  let broken = 0;
  for (const result of results) {
    const name = sceneName(result);
    const before = known[name];
    const { difference } = result;
    if (!difference) {
      broken++;
      lines.push(`BROKEN ${name}: ${result.error}`);
      continue;
    }
    if (passes(difference, limitsOf(result))) {
      same++;
      if (before) lines.push(`FIXED ${name}: take it out of known.json with --record`);
      continue;
    }
    const always = atRest[sceneName({ ...result, state: 'rest' })];
    if (always && passes(difference, worse(always))) continue;
    next[name] = { ...difference, reason: before?.reason ?? '' };
    if (!before || !passes(difference, worse(before)))
      lines.push(`DIFFERS ${name}: ${describe(difference)}`);
    else if (!before.reason) lines.push(`UNEXPLAINED ${name}: known.json does not say why`);
  }
  const failed = lines.length > 0;
  const summary = {
    scenes: results.length,
    same,
    different: results.length - same - broken,
    broken,
  };
  lines.push(
    `${summary.scenes} scenes: ${same} the same, ${summary.different} differ, ${broken} broken`,
  );
  if (write)
    writeFileSync(
      write.file,
      `${JSON.stringify({ summary, drawn: write.drawn, results }, null, 1)}\n`,
    );
  return { failed, summary, lines, next };
}
