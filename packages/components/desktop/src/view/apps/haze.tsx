/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { px } from '@kgx/ir';
import { Box, createSpring, useKgxUi } from '@kgx/ui';
import { travelOf } from '../../gestures/travel.js';
import { useShell } from '../context.js';

const MOST = 12;
/** Each step draws the layer anew, so there are not more than one can see. */
const STEP = 1;

/**
 * How blurred something is that comes with the fingers or by itself, and is led back in the same
 * way: it follows what `useLaunchpadLayer` does to its place.
 */
function useHaze(open: boolean): number {
  const travel = travelOf(useShell());
  const panel = React.useSyncExternalStore(travel.subscribe, travel.panel, travel.panel);
  const still = useKgxUi().viewport.reducedMotion;
  const [haze, setHaze] = React.useState(MOST);
  const now = React.useRef(0);
  React.useLayoutEffect(() => {
    const show = (progress: number): void => {
      now.current = progress;
      setHaze(
        still ? 0 : Math.round(((1 - Math.min(1, Math.max(0, progress))) * MOST) / STEP) * STEP,
      );
    };
    if (panel === 'launchpad') {
      const update = (): void => show(travel.progress);
      update();
      return travel.watch(update);
    }
    const spring = createSpring(now.current, 360, 36, show);
    spring.set(open ? 1 : 0);
    return () => spring.stop();
  }, [open, panel, travel, still]);
  return haze;
}

/** Only this box follows each step of the way: what is in it is not rendered again. */
export function Haze({
  open,
  height,
  children,
}: {
  readonly open: boolean;
  readonly height: number;
  readonly children: React.ReactNode;
}): React.ReactElement {
  const blur = useHaze(open);
  return (
    <Box style={{ layout: { height: px(height) }, ...(blur > 0 ? { blur } : {}) }}>{children}</Box>
  );
}
