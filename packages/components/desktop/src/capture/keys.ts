/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { Compositor } from '@kgx/spaces';
import type { CaptureController } from './controller.js';
import type { CapturePhase } from './types.js';

export interface CaptureKeys {
  readonly compositor?: Pick<Compositor, 'shortcuts'> | undefined;
  /** Whether an area is being drawn at the moment. */
  readonly dragging: () => boolean;
  /** Space is held while drawing: the area moves instead of growing. */
  readonly carry: (on: boolean) => void;
  readonly leave: () => void;
  readonly take: () => void;
}

/** Escape leaves, Space changes between an area and a window, Return takes what is chosen. */
export function useCaptureKeys(
  controller: CaptureController,
  phase: CapturePhase,
  keys: CaptureKeys,
): void {
  const live = React.useRef(keys);
  live.current = keys;
  const { compositor } = keys;
  React.useEffect(() => {
    if (phase === 'idle' || phase === 'recording') return undefined;
    /** True when the key meant something here. */
    const press = (key: string): boolean => {
      if (key === 'escape') {
        live.current.leave();
        controller.cancel();
        return true;
      }
      if (key === 'space') {
        if (live.current.dragging()) live.current.carry(true);
        else if (phase === 'crosshair' || phase === 'window-pick')
          controller.toggleWindowPickMode();
        else return false;
        return true;
      }
      if (key !== 'enter' || phase !== 'hud') return false;
      live.current.take();
      return true;
    };
    if (typeof window === 'undefined')
      return compositor?.shortcuts(['escape', 'space', 'enter'], (event) => {
        if (event.type !== 'released') press(event.shortcut);
      });
    const onKeyDown = (event: KeyboardEvent): void => {
      const key = event.key === ' ' ? 'space' : event.key.toLowerCase();
      if (!press(key)) return;
      event.preventDefault();
      if (key !== 'enter') event.stopPropagation();
    };
    const onKeyUp = (event: KeyboardEvent): void => {
      if (event.key === ' ') live.current.carry(false);
    };
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
    };
  }, [phase, controller, compositor]);
}
