/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { around, type Display, type DisplaysPort, type ScreenLayout } from '@kgx/desktop';

/** How long the window may take to follow displays that have changed. */
const FOLLOWS_MS = 1500;

/**
 * Where the displays lie in a window over all of them. Nothing when the window is not that: Sway
 * may have refused it, or it has not followed the displays yet.
 */
export function screensIn(
  displays: readonly Display[],
  width: number,
  height: number,
): readonly ScreenLayout[] | undefined {
  if (displays.length === 0) return undefined;
  const all = around(displays);
  if (Math.abs(all.width - width) > 1 || Math.abs(all.height - height) > 1) return undefined;
  return displays.map(({ id, name, frame }) => ({
    id,
    ...(name === undefined ? {} : { name }),
    frame: { ...frame, x: frame.x - all.x, y: frame.y - all.y },
    // Places of windows count in whole points.
    scale: 1,
  }));
}

const NONE: readonly Display[] = [];
const never = (): (() => void) => () => undefined;

/** The screens of a window of this size. */
export function useScreens(
  port: DisplaysPort | undefined,
  width: number,
  height: number,
): readonly ScreenLayout[] {
  const read = (): readonly Display[] => port?.state().displays ?? NONE;
  const displays = React.useSyncExternalStore(port?.subscribe ?? never, read, read);
  const found = React.useMemo(() => screensIn(displays, width, height), [displays, width, height]);
  const one = React.useMemo<readonly ScreenLayout[]>(
    () => [{ id: 'KGX-1', frame: { x: 0, y: 0, width, height }, scale: 1 }],
    [width, height],
  );
  const [last, keep] = React.useState(found);
  // The displays and the window do not change at the same moment. Meanwhile the old ones stay, or
  // the windows of the person would go to one screen and back.
  React.useEffect(() => {
    if (found) {
      keep(found);
      return undefined;
    }
    const timer = setTimeout(() => keep(undefined), FOLLOWS_MS);
    return () => clearTimeout(timer);
  }, [found]);
  return found ?? last ?? one;
}
