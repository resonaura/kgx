/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { ProgramWindow } from './host.js';

/**
 * For the outermost box of a program without a field to write in. It takes the keys when its window
 * comes to the front, so that shortcuts work before anything in it is pressed. It takes them again
 * when another `place` of the program is shown: what had them may have gone with the last one.
 */
export function useWindowKeys(
  { controls }: ProgramWindow,
  place?: string,
): React.RefObject<unknown> {
  const ground = React.useRef<unknown>(null);
  const active = controls?.active !== false;
  React.useEffect(() => {
    const node = ground.current;
    if (!active || typeof node !== 'object' || node === null) return;
    if ('focus' in node && typeof node.focus === 'function')
      // A window that reaches below the screen does not pull the desktop up.
      node.focus({ preventScroll: true });
  }, [active, place]);
  return ground;
}
