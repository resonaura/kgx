/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, type UiStyleSpec } from '@kgx/ir';

/** What a field shows when a person comes to it with the keyboard. */
export const FOCUS_RING: UiStyleSpec = {
  border: { width: 2, style: 'solid', color: colorToken('focusRing') },
};

/** The same for a box around a field: the focus is inside of it, and a pointer did not bring it. */
export function useRingAround(): {
  readonly ring: UiStyleSpec | undefined;
  readonly listeners: {
    readonly onPointerDownCapture: () => void;
    readonly onFocusCapture: () => void;
    readonly onBlurCapture: () => void;
  };
} {
  const pressed = React.useRef(false);
  const [shown, setShown] = React.useState(false);
  const listeners = React.useMemo(
    () => ({
      onPointerDownCapture: () => {
        pressed.current = true;
      },
      onFocusCapture: () => {
        setShown(!pressed.current);
        pressed.current = false;
      },
      onBlurCapture: () => {
        setShown(false);
        pressed.current = false;
      },
    }),
    [],
  );
  return { ring: shown ? FOCUS_RING : undefined, listeners };
}
