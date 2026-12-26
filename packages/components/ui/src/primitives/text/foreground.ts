/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createContext, useRef } from 'react';
import type { ColorValue } from '@kgx/ir';

export const ForegroundContext = createContext<ColorValue | undefined>(undefined);

/** Structural equality for immutable `ColorValue` objects so context providers keep stable identity. */
export function sameColorValue(a: ColorValue | undefined, b: ColorValue | undefined): boolean {
  if (a === b) return true;
  if (!a || !b || a.kind !== b.kind) return false;
  switch (a.kind) {
    case 'token':
      return b.kind === 'token' && a.name === b.name && a.alpha === b.alpha;
    case 'rgba':
      return b.kind === 'rgba' && a.r === b.r && a.g === b.g && a.b === b.b && a.a === b.a;
    case 'oklch':
      return b.kind === 'oklch' && a.l === b.l && a.c === b.c && a.h === b.h && a.a === b.a;
    case 'mix':
      return (
        b.kind === 'mix' &&
        a.ratio === b.ratio &&
        sameColorValue(a.base, b.base) &&
        sameColorValue(a.target, b.target)
      );
    case 'transparent':
    case 'current':
      return true;
  }
}

/** Keeps the prior `ColorValue` object reference while its semantic value is unchanged. */
export function useStableForegroundColor(color: ColorValue | undefined): ColorValue | undefined {
  const ref = useRef<ColorValue | undefined>(color);
  if (!sameColorValue(ref.current, color)) {
    ref.current = color;
  }
  return ref.current;
}
