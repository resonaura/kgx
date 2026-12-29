/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  isOver,
  PAPERS,
  type InkHue,
  type Printer,
  type PrintJob,
  type Supply,
} from '@kgx/desktop/programs';
import type { Facts } from './ipp.js';

/** What is asked for: the service has hundreds of values for each printer. */
export const PRINTER_FACTS = [
  'printer-name',
  'printer-info',
  'printer-location',
  'printer-make-and-model',
  'device-uri',
  'printer-state',
  'printer-state-reasons',
  'color-supported',
  'sides-supported',
  'media-supported',
  'marker-names',
  'marker-colors',
  'marker-levels',
  'marker-types',
];
export const JOB_FACTS = [
  'job-id',
  'job-name',
  'job-originating-user-name',
  'job-state',
  'job-state-reasons',
  'job-printer-uri',
  'job-priority',
  'job-k-octets',
  'job-impressions',
  'job-impressions-completed',
  'job-media-sheets-completed',
  'job-preserved',
  'time-at-creation',
];

const REASONS: readonly (readonly [RegExp, string])[] = [
  [/^media-jam/, 'The paper is jammed.'],
  [/^media-(empty|needed)/, 'The printer is out of paper.'],
  [/^(cover|door|interlock)-open/, 'A cover of the printer is open.'],
  [/^(marker-supply|toner)-empty/, 'The ink is empty.'],
  [/^(marker-supply|toner)-low/, 'The ink is running low.'],
  [/^output-area-full/, 'The tray for printed sheets is full.'],
];
const AWAY = /^(offline|connecting-to-device|timed-out|shutdown)/;

const HUES: Readonly<Record<string, InkHue>> = {
  '#00ffff': 'cyan',
  '#ff00ff': 'magenta',
  '#ffff00': 'yellow',
  '#000000': 'black',
};
function hueOf(color: string, name: string): InkHue {
  const known = HUES[color.toLowerCase()];
  const words = name.toLowerCase();
  return known ?? Object.values(HUES).find((hue) => words.includes(hue)) ?? 'other';
}

function suppliesOf(facts: Facts): readonly Supply[] {
  const colors = facts.texts('marker-colors');
  const types = facts.texts('marker-types');
  const levels = facts.numbers('marker-levels');
  return facts.texts('marker-names').flatMap((name, at): readonly Supply[] => {
    // A box for what is left over is no ink.
    if (/waste/i.test(types[at] ?? '')) return [];
    const level = levels[at];
    // Below zero the printer says that it does not know.
    const known = level !== undefined && level >= 0 && level <= 100;
    return [{ name, hue: hueOf(colors[at] ?? '', name), ...(known ? { level } : {}) }];
  });
}

export function printerOf(facts: Facts, standard: string): Printer {
  const id = facts.text('printer-name');
  const reasons = facts.texts('printer-state-reasons');
  const media = new Set(facts.texts('media-supported'));
  const papers = PAPERS.filter((one) => media.has(one.id)).map((one) => one.id);
  const model = facts.text('printer-make-and-model');
  const state = facts.number('printer-state');
  const trouble = REASONS.find(([sign]) => reasons.some((one) => sign.test(one)))?.[1];
  const inks = [...facts.texts('marker-types'), model].join(' ');
  return {
    id,
    name: facts.text('printer-info') || id,
    model,
    place: facts.text('printer-location'),
    address: cleanAddress(facts.text('device-uri')),
    kind: /ink(jet|-?cartridge|-?tank)?\b|deskjet|officejet|pixma/i.test(inks) ? 'inkjet' : 'laser',
    state: reasons.some((one) => AWAY.test(one))
      ? 'offline'
      : state === 5
        ? 'paused'
        : state === 4
          ? 'printing'
          : 'idle',
    ...(trouble ? { trouble } : {}),
    standard: id === standard,
    color: facts.is('color-supported') ?? false,
    duplex: facts.texts('sides-supported').some((one) => one.startsWith('two-sided')),
    // One that tells none takes what the service makes of it.
    papers: papers.length > 0 ? papers : PAPERS.map((one) => one.id),
    supplies: suppliesOf(facts),
  };
}

/** Addresses may have a password in them. */
function cleanAddress(address: string): string {
  return address.replace(/^([a-z][a-z0-9+.-]*:\/\/)[^/@]*@/i, '$1');
}

const STATES: Readonly<Record<number, PrintJob['state']>> = {
  3: 'waiting',
  4: 'held',
  5: 'printing',
  6: 'waiting',
  7: 'canceled',
  8: 'failed',
  9: 'done',
};

export interface CupsJob extends PrintJob {
  readonly priority: number;
}

/** `sheets` is what this program knows of the job, as the service does not always count them. */
export function jobOf(facts: Facts, sheets?: number): CupsJob | null {
  const id = facts.number('job-id');
  const state = STATES[facts.number('job-state') ?? 0];
  if (id === undefined || !state) return null;
  const pages = sheets ?? facts.number('job-impressions');
  const out =
    facts.number('job-impressions-completed') ?? facts.number('job-media-sheets-completed') ?? 0;
  const size = facts.number('job-k-octets');
  const printer = facts.text('job-printer-uri').split('/').at(-1) ?? '';
  return {
    id: String(id),
    printer: decoded(printer),
    name: facts.text('job-name') || 'Document',
    user: facts.text('job-originating-user-name'),
    state,
    submitted: (facts.number('time-at-creation') ?? 0) * 1000,
    ...(pages ? { pages } : {}),
    printed: state === 'done' && pages ? pages : pages ? Math.min(out, pages) : out,
    ...(size ? { bytes: size * 1024 } : {}),
    again: isOver({ state }) && (facts.is('job-preserved') ?? false),
    priority: facts.number('job-priority') ?? 50,
  };
}

function decoded(name: string): string {
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
}

/** As the service takes them: the most urgent first, then as they came; what is over comes last. */
export function inOrder(jobs: readonly CupsJob[]): readonly CupsJob[] {
  const rank = ({ state }: CupsJob): number =>
    state === 'printing' ? 0 : state === 'waiting' || state === 'held' ? 1 : 2;
  return jobs.toSorted(
    (a, b) =>
      rank(a) - rank(b) ||
      (rank(a) === 2
        ? Number(b.id) - Number(a.id)
        : b.priority - a.priority || Number(a.id) - Number(b.id)),
  );
}

/** The urgency that puts jobs into this order, for those only whose urgency is to change. */
export function urgencies(wanted: readonly CupsJob[]): readonly (readonly [string, number])[] {
  const last = wanted.at(-1);
  if (!last) return [];
  let level = last.priority;
  const found: [string, number][] = [];
  for (let at = wanted.length - 2; at >= 0; at -= 1) {
    const job = wanted[at];
    const next = wanted[at + 1];
    if (!job || !next) continue;
    const least = Number(job.id) < Number(next.id) ? level : level + 1;
    level = Math.max(least, Math.min(job.priority, 100));
    if (level > 100) throw new Error('These jobs cannot be put into another order.');
    if (level !== job.priority) found.push([job.id, level]);
  }
  return found;
}
