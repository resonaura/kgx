/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { TimeLocale } from '../../locale/state.js';
import { inEnglish, phraseWords, type Tell } from '../../locale/phrase.js';
import { say } from '../../locale/messages.js';
import { formatMoment } from '../../locale/system.js';
import { Formats } from '../monitor/model/formats.js';
import type { Fact, InfoItem, InfoTable, SectionId, Value } from './model.js';
import { SECTION_NAMES } from './names.js';

/** Writes values in a language. */
export class Words {
  private readonly formats: Formats;

  constructor(
    readonly t: Tell,
    private readonly locale: TimeLocale,
  ) {
    this.formats = new Formats(locale);
  }

  value(value: Value | undefined): string {
    if (value === undefined) return '';
    if (typeof value === 'object') {
      if ('bytes' in value) return this.formats.bytes(value.bytes);
      if ('date' in value)
        return formatMoment(this.locale, value.date, { dateStyle: 'medium', timeStyle: 'short' });
    }
    return phraseWords(value, this.t);
  }
}

/** The words for what is told outside of what is drawn, as menus and files are. */
export const wordsOf = (locale: TimeLocale): Words =>
  new Words((text, values) => say(locale.preferredLanguages, text, values), locale);

/** A fact as a line, with how deep it stands. */
export interface FactLine {
  readonly depth: number;
  readonly label: string;
  readonly value?: string;
}
export const linesOf = (facts: readonly Fact[], words: Words, depth = 0): readonly FactLine[] =>
  facts.flatMap(({ label, value, facts: inner }) => [
    {
      depth,
      label: words.value(label),
      ...(value === undefined ? {} : { value: words.value(value) }),
    },
    ...(inner ? linesOf(inner, words, depth + 1) : []),
  ]);

const lineText = ({ depth, label, value }: FactLine): string =>
  `${'  '.repeat(depth)}${label}:${value === undefined ? '' : ` ${value}`}`;

export const itemText = (item: InfoItem, words: Words): string =>
  [`${words.value(item.name)}:`, '', ...linesOf(item.facts, words, 1).map(lineText), ''].join('\n');

export type Report = readonly {
  readonly id: SectionId;
  readonly table: InfoTable;
}[];

/** All of it as text, in the language of the person. */
export const reportText = (report: Report, words: Words): string =>
  report
    .map(({ id, table: { items, note } }) =>
      [
        `${words.t(SECTION_NAMES[id])}:`,
        '',
        ...(items.length === 0 && note !== undefined ? [`  ${words.value(note)}`, ''] : []),
        ...items.map((item) => itemText(item, words).replace(/^(?=.)/gm, '  ')),
      ].join('\n'),
    )
    .join('\n');

const plain = (value: Value): string | number =>
  typeof value === 'object' && 'bytes' in value
    ? value.bytes
    : typeof value === 'object' && 'date' in value
      ? new Date(value.date).toISOString()
      : phraseWords(value, inEnglish);
const factData = ({ label, value, facts }: Fact): object => ({
  name: plain(label),
  ...(value === undefined ? {} : { value: plain(value) }),
  ...(facts ? { facts: facts.map(factData) } : {}),
});

/** All of it for programs: the names are English wherever it is made, amounts are in bytes. */
export const reportData = (report: Report, made: number): string =>
  `${JSON.stringify(
    {
      format: 'com.kazumigx.yuzuos.system-report',
      version: 1,
      made: new Date(made).toISOString(),
      sections: report.map(({ id, table: { items, note } }) => ({
        id,
        name: inEnglish(SECTION_NAMES[id]),
        ...(note === undefined ? {} : { note: plain(note) }),
        items: items.map(({ name, cells = {}, facts }) => ({
          name: plain(name),
          ...Object.fromEntries(
            Object.entries(cells).map(([column, value]) => [column, plain(value)]),
          ),
          facts: facts.map(factData),
        })),
      })),
    },
    null,
    2,
  )}\n`;
