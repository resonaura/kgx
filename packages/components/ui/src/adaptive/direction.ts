/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { UiStyleSpec } from '@kgx/ir';
import { useAdaptive } from './context.js';

/** Whether writing goes from right to left here. */
export function useRtl(): boolean {
  return useAdaptive(({ direction }) => direction === 'rtl');
}

const RTL: UiStyleSpec = { layout: { writingDirection: 'rtl' } };

/** For what a renderer draws outside of the page, where it does not get the direction from it. */
export function useWritingStyle(): UiStyleSpec | undefined {
  return useRtl() ? RTL : undefined;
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
