/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';

const Covered = React.createContext(false);

/**
 * Says that something lies over the whole tree below, such as a lock screen. Popovers are drawn
 * above everything else, so the ones of a covered tree close and are not drawn at all.
 */
export const PopoverShield = Covered.Provider;

/** Whether a popover may not be drawn now. One that was open is closed. */
export function useShielded(open: boolean, onOpenChange?: (open: boolean) => void): boolean {
  const covered = React.useContext(Covered);
  const change = React.useRef(onOpenChange);
  change.current = onOpenChange;
  React.useLayoutEffect(() => {
    if (covered && open) change.current?.(false);
  }, [covered, open]);
  return covered;
}
