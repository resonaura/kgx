/* @jsxImportSource @kgx/react */
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useCallback, useRef, type ReactElement, type ReactNode } from 'react';
import { PressBubble, useBubble } from '@kgx/host';

/** The engine tells of one press to all that hear it at once. A person cannot press this fast. */
const SAME_PRESS_MS = 40;

/**
 * Hears a press for a box, also from a button in it. The engine gives a press to the painted thing
 * under the pointer and to boxes around it that it does not cover, so a box may hear of one press
 * twice: from the engine and from the button.
 */
export function KgxPressArea({
  onPress,
  stopPropagation,
  render,
}: {
  readonly onPress: (() => void) | undefined;
  readonly stopPropagation: boolean | undefined;
  readonly render: (press: (() => void) | undefined) => ReactElement;
}) {
  const last = useRef(Number.NEGATIVE_INFINITY);
  const act = useCallback(() => {
    const now = performance.now();
    const again = now - last.current < SAME_PRESS_MS;
    last.current = now;
    if (!again) onPress?.();
  }, [onPress]);
  const bubble = useBubble(onPress && act, stopPropagation);
  return (
    <PressBubble.Provider value={bubble}>
      {render(onPress && (bubble ?? undefined))}
    </PressBubble.Provider>
  );
}

/** What a layer shows is not a part of the button that opened it. */
export const KgxLayerContent = ({ children }: { readonly children: ReactNode }) => (
  <PressBubble.Provider value={null}>{children}</PressBubble.Provider>
);
