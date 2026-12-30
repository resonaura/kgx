/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
import type { HostPressEvent } from '@kgx/host';
import type { PressableProps } from './elements.js';
import { deviceHapticEffect, type HapticPort, type HapticInput } from '../controls/haptics.js';

/** Only an explicitly tagged device command opts in. Navigation and synthetic activation stay quiet. */
export function withHapticFeedback(input: PressableProps, haptics?: HapticPort) {
  return {
    ...input,
    onActivate: input.onActivate
      ? (event?: { readonly source: HapticInput }) => {
          if (
            !input.disabled &&
            input.deviceAction &&
            (event?.source === 'pointer' || event?.source === 'touch')
          )
            haptics?.perform(deviceHapticEffect(input.deviceAction), event.source);
          input.onActivate?.();
        }
      : undefined,
    onPress: input.onPress
      ? (event: HostPressEvent) => {
          if (
            !input.disabled &&
            !input.onActivate &&
            input.deviceAction &&
            event.isTrusted &&
            event.detail > 0 &&
            event.button === 0
          )
            haptics?.perform(deviceHapticEffect(input.deviceAction), 'pointer');
          input.onPress?.(event);
        }
      : undefined,
  };
}
