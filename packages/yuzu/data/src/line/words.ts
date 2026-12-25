/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** What the window asks of the thread that has the database, and what it hears. */
export interface Ask {
  readonly id: number;
  readonly method: string;
  readonly args: readonly unknown[];
}
export type Answer =
  | { readonly id: number; readonly value: unknown }
  | { readonly id: number; readonly error: string };

type Fields = Readonly<Record<string, unknown>>;
export const fields = (value: unknown): Fields =>
  typeof value === 'object' && value !== null ? Object.fromEntries(Object.entries(value)) : {};

/** What a thread opens. */
export interface Place {
  readonly file: string;
  /** For programs that only look. */
  readonly readOnly?: boolean;
}
export type Job =
  | (Place & { readonly kind: 'notes'; readonly before?: string })
  | (Place & { readonly kind: 'calendar' });
