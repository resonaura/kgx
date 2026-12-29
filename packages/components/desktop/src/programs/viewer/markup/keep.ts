/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { MarkupPoint, SavedSignature } from '../types.js';

const isPoint = (value: unknown): value is MarkupPoint =>
  typeof value === 'object' &&
  value !== null &&
  'x' in value &&
  'y' in value &&
  Number.isFinite(value.x) &&
  Number.isFinite(value.y);

function signatureOf(value: unknown): SavedSignature | null {
  if (typeof value !== 'object' || value === null) return null;
  if (!('id' in value) || !('label' in value) || !('strokes' in value)) return null;
  const { id, label, strokes } = value;
  if (typeof id !== 'string' || typeof label !== 'string' || !Array.isArray(strokes)) return null;
  const lines = strokes.flatMap((stroke: unknown) =>
    Array.isArray(stroke) && stroke.every(isPoint) ? [stroke] : [],
  );
  if (lines.length === 0) return null;
  const aspect = 'aspect' in value ? value.aspect : undefined;
  return {
    id,
    label,
    strokes: lines,
    ...(typeof aspect === 'number' && aspect > 0 ? { aspect } : {}),
    ...('filled' in value && value.filled === true ? { filled: true } : {}),
  };
}

/** Signatures as they were kept. What is damaged is left out; null where nothing was kept. */
export function readSignatures(text: string | null): readonly SavedSignature[] | null {
  if (text === null) return null;
  try {
    const value: unknown = JSON.parse(text);
    return Array.isArray(value) ? value.flatMap((one) => signatureOf(one) ?? []) : null;
  } catch {
    return null;
  }
}

/** Finer than a hair on any page. */
const fine = (value: number): number => Math.round(value * 10_000) / 10_000;

export const writeSignatures = (signatures: readonly SavedSignature[]): string =>
  JSON.stringify(
    signatures.map(({ strokes, ...rest }) => ({
      ...rest,
      strokes: strokes.map((stroke) => stroke.map(({ x, y }) => ({ x: fine(x), y: fine(y) }))),
    })),
  );
