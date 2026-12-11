/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 *
 * The upstream ledger (`docs/upstream/ledger.json`): where KGX stands against GPUI, Zed's GPUI
 * crates and GPUIX, and what was decided about each upstream change. `docs/upstream/workflow.md`
 * says how it is kept.
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export const LEDGER_PATH = resolve(import.meta.dirname, '../../docs/upstream/ledger.json');

export const CATEGORIES = [
  'SECURITY',
  'PERFORMANCE',
  'MEMORY',
  'BUGFIX',
  'RENDERING',
  'TEXT SYSTEM',
  'LAYOUT',
  'PLATFORM',
  'ACCESSIBILITY',
  'API',
  'ARCHITECTURE',
  'TOOLING',
  'DEPENDENCY',
  'LICENSE',
] as const;

export const DECISIONS = [
  'ADOPTED',
  'ADAPTED',
  'ALREADY IMPLEMENTED',
  'SUPERSEDED BY KGX',
  'REJECTED',
  'DEFERRED',
  'NOT APPLICABLE',
  'NEEDS REVIEW',
  'BLOCKED',
] as const;

/** Where the work on an entry stands; `decision` is what was decided. */
export const STATES = ['analyzing', 'in progress', 'done'] as const;

export type Category = (typeof CATEGORIES)[number];
export type Decision = (typeof DECISIONS)[number];
export type State = (typeof STATES)[number];

export interface Checkpoint {
  readonly commit: string;
  readonly date: string;
  readonly note?: string;
}

export interface Source {
  readonly repo: string;
  readonly branch: string;
  /** Path prefixes to follow; empty follows the whole repository. */
  readonly paths: readonly string[];
  /** `(#N)` in a commit title at or above this number is a pull request of `repo`. */
  readonly foreignPrs?: { readonly from: number; readonly repo: string };
  /** The upstream revision KGX's sources descend from, or where tracking began. */
  readonly base: Checkpoint;
  /** Every change on `paths` up to here has a decision, in an entry or skipped as noise. */
  readonly lastReviewed: Checkpoint;
  /** Every ADOPTED or ADAPTED change up to here is in KGX. */
  readonly lastIntegrated: Checkpoint;
}

export interface Entry {
  readonly source: string;
  readonly commit: string;
  /** The same change in other sources, by source name. */
  readonly mirrors?: Readonly<Record<string, string>>;
  readonly pr?: string;
  readonly date: string;
  readonly title: string;
  readonly categories: readonly Category[];
  readonly subsystems: readonly string[];
  readonly state: State;
  readonly decision: Decision;
  readonly summary: string;
  readonly applicability: string;
  readonly overlap: string;
  readonly reason: string;
  readonly kgxFiles: readonly string[];
  readonly tests: string;
  readonly benchmarks: string;
  readonly license: string;
  /** Architecture, licence or breaking-change questions that need the owner's review. */
  readonly ownerReview?: string;
}

export interface Ledger {
  readonly sources: Readonly<Record<string, Source>>;
  readonly entries: readonly Entry[];
}

const SHA = /^[0-9a-f]{40}$/;
const DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

export function readLedger(path = LEDGER_PATH): Ledger {
  return JSON.parse(readFileSync(path, 'utf8')) as Ledger;
}

/** Every problem with `ledger`, empty when it is consistent. */
export function validateLedger(ledger: Ledger): string[] {
  const problems: string[] = [];
  const checkpoint = (where: string, point: Checkpoint) => {
    if (!SHA.test(point.commit)) problems.push(`${where}: commit is not a full SHA`);
    if (!DATE.test(point.date)) problems.push(`${where}: date is not ISO UTC`);
  };
  for (const [name, source] of Object.entries(ledger.sources)) {
    checkpoint(`${name}.base`, source.base);
    checkpoint(`${name}.lastReviewed`, source.lastReviewed);
    checkpoint(`${name}.lastIntegrated`, source.lastIntegrated);
    if (source.lastReviewed.date < source.base.date)
      problems.push(`${name}: reviewed before its base`);
    if (source.lastIntegrated.date > source.lastReviewed.date)
      problems.push(`${name}: integrated past what was reviewed`);
  }
  const seen = new Set<string>();
  ledger.entries.forEach((entry, index) => {
    const where = `entries[${index}] ${entry.title}`;
    const source = ledger.sources[entry.source];
    if (!source) problems.push(`${where}: unknown source ${entry.source}`);
    if (!SHA.test(entry.commit)) problems.push(`${where}: commit is not a full SHA`);
    if (!DATE.test(entry.date)) problems.push(`${where}: date is not ISO UTC`);
    for (const [mirror, commit] of Object.entries(entry.mirrors ?? {})) {
      if (!ledger.sources[mirror]) problems.push(`${where}: unknown mirror source ${mirror}`);
      if (!SHA.test(commit)) problems.push(`${where}: mirror commit is not a full SHA`);
    }
    const key = `${entry.source}:${entry.commit}`;
    if (seen.has(key)) problems.push(`${where}: duplicate entry`);
    seen.add(key);
    if (entry.categories.length === 0) problems.push(`${where}: no category`);
    for (const category of entry.categories)
      if (!CATEGORIES.includes(category)) problems.push(`${where}: unknown category ${category}`);
    if (!DECISIONS.includes(entry.decision))
      problems.push(`${where}: unknown decision ${entry.decision}`);
    if (!STATES.includes(entry.state)) problems.push(`${where}: unknown state ${entry.state}`);
    for (const field of ['summary', 'applicability', 'overlap', 'reason', 'license'] as const)
      if (entry[field].trim() === '') problems.push(`${where}: ${field} is empty`);
    const ported = entry.decision === 'ADOPTED' || entry.decision === 'ADAPTED';
    if (ported && entry.state === 'done' && entry.kgxFiles.length === 0)
      problems.push(`${where}: a ported change names the KGX files it changed`);
    if (ported && entry.state === 'done' && entry.tests.trim() === '')
      problems.push(`${where}: a ported change records its test results`);
  });
  return problems;
}
