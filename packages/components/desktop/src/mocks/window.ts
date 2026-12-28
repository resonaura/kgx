/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { FRAME } from '@kgx/shell';
import { areaOf, reportRect, screenOf, type Rect } from '@kgx/spaces';
import type { ProgramWindow } from '../programs/host.js';
import { useLiveWindow, useShell } from '../view/context.js';
import { useWindowControls } from '../view/controls.js';
import type { MockSystem } from './system.js';

export interface Props {
  readonly id: number;
  readonly system: MockSystem;
}

/** The window of a program that runs in the page of the shell. */
export function useProgramWindow({ id, system: { compositor } }: Props): ProgramWindow {
  const controls = useWindowControls(id);
  const width = useLiveWindow(id, (window) => window?.rect.width ?? 0);
  const height = useLiveWindow(id, (window) => window?.rect.height ?? 0);
  const backdrop = React.useCallback(
    (parts: readonly Rect[], look?: 'glass' | 'vibrancy') =>
      compositor.change(id, { backdrop: parts, ...(look ? { backdropLook: look } : {}) }),
    [compositor, id],
  );
  const shell = useShell();
  const resize = React.useCallback(
    (size: { readonly width: number; readonly height: number }) => {
      compositor.change(id, { minWidth: size.width, minHeight: size.height });
      const { desktop: before } = shell.state();
      const window = before.windows[id];
      if (!window) return;
      const area = areaOf(screenOf(before, window));
      const title = compositor.state().windows.find((one) => one.id === id)?.wantsFrame;
      const { rect } = window;
      const right = area.x + area.width - size.width - 8;
      shell.act((desktop) =>
        reportRect(desktop, id, {
          x: Math.max(area.x, Math.min(rect.x, right)),
          y: rect.y,
          width: size.width,
          height: size.height + (title ? FRAME.title : 0),
        }),
      );
    },
    [compositor, id, shell],
  );
  return React.useMemo(
    () => ({ width, height, controls, backdrop, resize }),
    [width, height, controls, backdrop, resize],
  );
}
