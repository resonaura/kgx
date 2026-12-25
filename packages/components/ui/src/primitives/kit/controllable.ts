/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import * as React from 'react';
import { useAdaptive } from '../../adaptive/context.js';
import { useKgxUi } from '../context.js';
import type { ControlSize } from '../../tokens/controls.js';

export const ModalControlSizeContext = React.createContext<ControlSize | undefined>(undefined);
export const GlassWithinContext = React.createContext<boolean>(false);
/** The rounding of the window that dialogs belong to, in points; null where that is the page. */
export const WindowRadiusContext = React.createContext<number | null>(null);
export { ButtonGroupContext } from './button/context.js';

export function useControlSize(explicit?: ControlSize, fallback: ControlSize = 'md'): ControlSize {
  const modalSize = React.useContext(ModalControlSizeContext);
  const { controlSize } = useKgxUi();
  return explicit ?? modalSize ?? controlSize ?? fallback;
}

/**
 * Finger-sized controls where a finger is what people have: a phone or a tablet, not a narrow
 * window or a laptop whose screen also takes touch.
 */
export function usePlatformControlSize(explicit?: ControlSize): ControlSize {
  const { host } = useKgxUi();
  const touch = useAdaptive(({ input }) => input.available.includes('touch') && !input.hover);
  return useControlSize(explicit, touch || host.target === 'react-native' ? 'lg' : 'sm');
}

export function useControllable<T, Out extends T = T>(
  controlled: T | undefined,
  defaultValue: T,
  onChange?: (value: Out) => void,
): readonly [T, (next: Out) => void] {
  const [uncontrolled, setUncontrolled] = React.useState(defaultValue);
  const isControlled = controlled !== undefined;
  const current = isControlled ? controlled : uncontrolled;
  const onChangeRef = React.useRef(onChange);
  onChangeRef.current = onChange;

  const set = React.useCallback(
    (next: Out) => {
      if (!isControlled) setUncontrolled(next);
      onChangeRef.current?.(next);
    },
    [isControlled],
  );

  return [current, set] as const;
}

/** How long a press rests on a control before it claims a touch gesture (in ms). */
export const HOLD_MS = 200;

export function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

export function held(at: number, moved: boolean): boolean {
  return moved || nowMs() - at >= HOLD_MS;
}
