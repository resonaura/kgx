/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { EventPayload, InteractiveEvent } from '@kgx/react';
import type { HostPressableProps } from '@kgx/host';

export function kgxSecondaryHandler(onSecondaryPress?: () => void) {
  if (!onSecondaryPress) return undefined;
  return (event: EventPayload) => {
    if (event.isRightClick || event.button === 2) onSecondaryPress();
  };
}

/** The engine gives a click to the boxes around the button too, unless it ends here. */
export function kgxClickHandler(
  onActivate: HostPressableProps['onActivate'],
  onPress?: HostPressableProps['onPress'],
  onDoublePress?: () => void,
  stops?: boolean,
) {
  return (event: InteractiveEvent) => {
    // A key pressed here is still heard around, as in a browser.
    if (stops && !event.key) event.stopPropagation?.();
    onPress?.({
      detail: event.key ? 0 : (event.clickCount ?? 1),
      altKey: event.modifiers?.alt ?? false,
      shiftKey: event.modifiers?.shift ?? false,
      ctrlKey: event.modifiers?.ctrl ?? false,
      metaKey: event.modifiers?.cmd ?? false,
      button: event.button ?? 0,
      isTrusted: event.key !== undefined || event.button !== undefined,
    });
    onActivate?.({
      source: event.key ? 'keyboard' : event.button === 0 ? 'pointer' : 'programmatic',
    });
    // The engine counts by the time of the clicks, however late they are heard here.
    if (!event.key && event.clickCount === 2) onDoublePress?.();
  };
}
