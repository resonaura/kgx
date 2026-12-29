/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { insets, type rgba } from '@kgx/ir';
import { Row, Text } from '@kgx/ui';
import { useSystemTimeLocale, wallFormat } from '../system.js';
import type { TimeLocale } from '../state.js';

export interface TimePart {
  readonly text: string;
  /** Before noon or after it. Some languages say that first. */
  readonly period: boolean;
}

const SPACES = /[\s\u00a0\u202f]+/gu;
const partsAt = (
  s: TimeLocale,
  minutes: number,
  options: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormatPart[] =>
  wallFormat(s, options).formatToParts(new Date(Date.UTC(2026, 0, 1, 0, minutes)));

/** The time so many minutes after midnight, in the order the language says it. */
export function timeParts(s: TimeLocale, minutes: number): readonly TimePart[] {
  const parts = partsAt(s, minutes, {
    hour: s.is24HourTime ? '2-digit' : 'numeric',
    minute: '2-digit',
  });
  const digits = parts
    .filter((part) => part.type !== 'dayPeriod')
    .map((part) => part.value)
    .join('')
    .replace(SPACES, ' ')
    .trim();
  const at = parts.findIndex((part) => part.type === 'dayPeriod');
  if (at < 0) return [{ text: digits, period: false }];
  const word = { text: parts[at]!.value.replace(SPACES, ' '), period: true };
  const time = { text: digits, period: false };
  return at < parts.findIndex((part) => part.type === 'hour') ? [word, time] : [time, word];
}

export const timeText = (s: TimeLocale, minutes: number): string => {
  const parts = timeParts(s, minutes);
  // A word that leads in these languages is written together with the digits.
  return parts.map((part) => part.text).join(parts[0]?.period ? '' : ' ');
};

/** `3PM`, or `15`. For the head of a narrow column. */
export function hourText(s: TimeLocale, hour: number): string {
  const wrapped = ((Math.round(hour) % 24) + 24) % 24;
  if (s.is24HourTime) return String(wrapped).padStart(2, '0');
  return partsAt(s, wrapped * 60, { hour: 'numeric' })
    .filter((part) => part.type === 'hour' || part.type === 'dayPeriod')
    .map((part) => part.value.replace(SPACES, ''))
    .join('');
}

/** A half of the day by name, as the language calls it. */
export const periodName = (s: TimeLocale, half: 'AM' | 'PM'): string =>
  timeParts({ ...s, is24HourTime: false }, half === 'AM' ? 9 * 60 : 21 * 60).find(
    (part) => part.period,
  )?.text ?? half;

/** A time in large digits, with the half of the day smaller beside it. */
export function TimeLabel({
  minutes,
  size,
  periodSize,
  weight = 400,
  periodWeight = weight,
  lift = 2,
  color,
  quiet = false,
  tight = false,
}: {
  readonly minutes: number;
  readonly size: number;
  readonly periodSize: number;
  readonly weight?: 400 | 500 | 600 | 700;
  readonly periodWeight?: 400 | 500 | 600 | 700;
  /** How far the small word stands above the line below. */
  readonly lift?: number;
  readonly color?: ReturnType<typeof rgba>;
  /** The small word is in the second colour of the text. */
  readonly quiet?: boolean;
  readonly tight?: boolean;
}): React.ReactElement {
  const system = useSystemTimeLocale();
  return (
    <Row align="end" gapPx={tight ? 1 : 3}>
      {timeParts(system, minutes).map((part) => (
        <Text
          key={part.period ? 'period' : 'time'}
          size={part.period ? periodSize : size}
          weight={part.period ? periodWeight : weight}
          {...(part.period && quiet ? { tone: 'secondary' as const } : {})}
          style={{
            ...(part.period ? { layout: { padding: insets(0, 0, lift, 0) } } : {}),
            typography: {
              lineHeight: 1.05,
              tabularNums: true,
              ...(color ? { color } : {}),
            },
          }}
        >
          {part.text}
        </Text>
      ))}
    </Row>
  );
}
