/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export interface Ask {
  readonly signal?: AbortSignal;
  readonly fetch?: typeof globalThis.fetch;
}
/** These services are free and belong to others: an answer is asked for once and kept a while. */
const KEPT_MS = 10 * 60_000;
const MOST_KEPT = 120;
const WAIT_MS = 12_000;
const kept = new Map<string, { readonly answer: unknown; readonly at: number }>();

export class MapServiceError extends Error {
  /** What the server said, or 0 when it was not reached. */
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'MapServiceError';
    this.status = status;
  }
}

export async function askJson(
  url: string,
  { signal, fetch = globalThis.fetch }: Ask,
): Promise<unknown> {
  const before = kept.get(url);
  if (before && Date.now() - before.at < KEPT_MS) return before.answer;
  const late = AbortSignal.timeout(WAIT_MS);
  const response = await fetch(url, { signal: signal ? AbortSignal.any([signal, late]) : late });
  if (!response.ok)
    throw new MapServiceError(`${new URL(url).host}: ${response.status}`, response.status);
  const answer: unknown = await response.json();
  kept.delete(url);
  kept.set(url, { answer, at: Date.now() });
  const [oldest] = kept.keys();
  if (kept.size > MOST_KEPT && oldest !== undefined) kept.delete(oldest);
  return answer;
}

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
export const listOf = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);
export const textOf = (value: unknown): string | undefined =>
  typeof value === 'string' && value !== '' ? value : undefined;
export const numberOf = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : 0;
