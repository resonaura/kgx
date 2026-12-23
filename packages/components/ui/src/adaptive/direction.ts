/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useAdaptive } from './context.js';

/** Whether writing goes from right to left here. */
export function useRtl(): boolean {
  return useAdaptive(({ direction }) => direction === 'rtl');
}

const TURNED: Readonly<Record<string, string>> = {
  ArrowLeft: 'ArrowRight',
  ArrowRight: 'ArrowLeft',
};

/**
 * The key a component should act on. A row turns over with the writing, so the arrow that goes on
 * to the next item is the left one there. Up, down and all the rest stay what they are.
 */
export function readingKey(key: string, rtl: boolean): string {
  return rtl ? (TURNED[key] ?? key) : key;
}
