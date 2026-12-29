/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Range } from './types.js';
import { DAY } from './hours.js';

export type Fields = Readonly<Record<string, unknown>>;
export const fields = (value: unknown): Fields =>
  typeof value === 'object' && value !== null ? Object.fromEntries(Object.entries(value)) : {};
export const list = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);
export const text = (value: unknown): string => (typeof value === 'string' ? value : '');
/** Numbers come as texts from some. */
export function number(value: unknown): number | null {
  const found = typeof value === 'string' && value !== '' ? Number(value) : value;
  return typeof found === 'number' && Number.isFinite(found) ? found : null;
}

/** What an open address tells; null for what it does not know. */
export async function tellJson(
  get: typeof fetch,
  url: string,
  name: string,
  signal: AbortSignal,
): Promise<unknown> {
  const answer = await get(url, { signal });
  if (answer.status === 404) return null;
  if (!answer.ok) throw new Error(`${name}: ${answer.status}`);
  return answer.json();
}

const DAYS: Readonly<Record<Exclude<Range, 'YTD' | 'ALL'>, number>> = {
  '1D': 1,
  '1W': 7,
  '1M': 30,
  '3M': 91,
  '6M': 182,
  '1Y': 365,
  '2Y': 730,
  '5Y': 1826,
  '10Y': 3652,
};
/** When a range begins that ends now. */
export function startOf(range: Range, now: number, first: number): number {
  if (range === 'ALL') return first;
  if (range === 'YTD') return Date.UTC(new Date(now).getUTCFullYear(), 0, 1);
  return Math.max(first, now - DAYS[range] * DAY);
}
