/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { keepElementVisibleInScroll, readScrollLeft } from '@kgx/host';

export interface RailScroll {
  /** The choices need more room than the bar has. */
  readonly active: boolean;
  readonly barRef: React.RefObject<unknown>;
  readonly selectedRef: React.RefObject<unknown>;
  readonly offset: () => number;
}

/** Lets a bar of choices scroll sideways when its labels do not fit, with the chosen one in view. */
export function useRailScroll({
  needed,
  available,
  selectedIndex,
  reducedMotion,
}: {
  /** Width of all choices, or 0 while they are not measured. */
  readonly needed: number;
  readonly available: number;
  readonly selectedIndex: number;
  readonly reducedMotion: boolean;
}): RailScroll {
  const barRef = React.useRef<unknown>(null);
  const selectedRef = React.useRef<unknown>(null);
  const active = needed > 0 && available > 0 && needed > available + 1;
  React.useEffect(() => {
    if (!active || !barRef.current || !selectedRef.current) return;
    keepElementVisibleInScroll(barRef.current, selectedRef.current, {
      axis: 'x',
      align: 'center',
      reducedMotion,
    });
  }, [active, selectedIndex, reducedMotion]);
  const offset = React.useCallback(() => (active ? readScrollLeft(barRef.current) : 0), [active]);
  return { active, barRef, selectedRef, offset };
}
