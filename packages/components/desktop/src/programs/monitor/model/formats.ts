/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { formatSystemNumber, systemLocale } from '../../../locale/system.js';
import type { TimeLocale } from '../../../locale/state.js';

const UNITS = ['byte', 'kilobyte', 'megabyte', 'gigabyte', 'terabyte'] as const;

/** What stands where the system tells nothing. */
export const NOTHING = '—';

/**
 * Numbers in the way of the person. The table writes thousands of them in a second, so what makes
 * the text is made once.
 */
export class Formats {
  private readonly made = new Map<string, (value: number) => string>();

  constructor(private readonly locale: TimeLocale) {}

  private by(key: string, options: Intl.NumberFormatOptions): (value: number) => string {
    const known = this.made.get(key);
    if (known) return known;
    const { locale } = this;
    const format = new Intl.NumberFormat(systemLocale(locale), options);
    // The signs of a person who has chosen their own are put in by the one place that knows them.
    const write =
      locale.numberFormat === 'regional'
        ? (value: number) => format.format(value)
        : (value: number) => formatSystemNumber(locale, value, options);
    this.made.set(key, write);
    return write;
  }

  readonly number = (value: number | null, digits = 0): string =>
    value === null
      ? NOTHING
      : this.by(`n${digits}`, { minimumFractionDigits: digits, maximumFractionDigits: digits })(
          value,
        );

  /** Of 100. */
  readonly percent = (value: number | null, digits = 1): string =>
    value === null
      ? NOTHING
      : this.by(`p${digits}`, {
          style: 'percent',
          minimumFractionDigits: digits,
          maximumFractionDigits: digits,
        })(value / 100);

  readonly bytes = (value: number | null): string => {
    if (value === null) return NOTHING;
    let step = 0;
    let left = value;
    while (left >= 999.95 && step < UNITS.length - 1) {
      left /= 1000;
      step += 1;
    }
    const digits = step < 2 ? 0 : step === 2 ? 1 : 2;
    return this.by(`b${step}`, {
      style: 'unit',
      unit: UNITS[step] ?? 'byte',
      unitDisplay: step === 0 ? 'long' : 'short',
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    })(left);
  };

  readonly watts = (value: number | null): string =>
    value === null ? NOTHING : `${this.number(value, 1)} W`;

  /** `1:02:03.45`: hours only where there are some. */
  readonly time = (ms: number | null): string => {
    if (ms === null) return NOTHING;
    const all = Math.floor(ms / 10);
    const pair = (value: number): string => String(value).padStart(2, '0');
    const hours = Math.floor(all / 360_000);
    const minutes = Math.floor(all / 6000) % 60;
    const rest = `${pair(Math.floor(all / 100) % 60)}.${pair(all % 100)}`;
    return hours > 0 ? `${hours}:${pair(minutes)}:${rest}` : `${minutes}:${rest}`;
  };

  /** `4:05`, in hours and minutes. */
  readonly span = (minutes: number | null): string =>
    minutes === null
      ? NOTHING
      : `${Math.floor(minutes / 60)}:${String(Math.round(minutes) % 60).padStart(2, '0')}`;
}
