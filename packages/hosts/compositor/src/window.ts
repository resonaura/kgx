/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { Compositor, CompositorState } from '@kgx/spaces';

export function useCompositor(compositor: Compositor): CompositorState {
  return React.useSyncExternalStore(compositor.subscribe, compositor.state, compositor.state);
}

export interface ClientWindowProps {
  readonly window: number;
  /** Cuts the corners of the picture. */
  readonly radius?: number;
  /** 0 for round corners, 1 for continuous ones. */
  readonly smoothing?: number;
  /** Round only the bottom corners (for server-decorated windows below a title bar). */
  readonly bottomOnly?: boolean;
}

/**
 * The window of another program, as large as the program drew it. What the person does on it goes
 * to the program.
 */
export function ClientWindow({
  window,
  radius = 0,
  smoothing = 0,
  bottomOnly = false,
}: ClientWindowProps): React.ReactElement {
  return React.createElement('client-window', { window, radius, smoothing, bottomOnly });
}
