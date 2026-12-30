/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { expect, it } from 'vitest';
import { createDesktop, type ClientWindowState } from '@kgx/spaces';
import { WindowBridge } from '../../src/core/bridge.js';
import type { AppsPort, WindowsPort } from '../../src/core/ports.js';

const client = (id: number, width: number, height: number, parent?: number): ClientWindowState => ({
  id,
  kind: 'wayland',
  title: `${id}`,
  x: 0,
  y: 0,
  width,
  height,
  focused: false,
  minimized: false,
  maximized: false,
  fullscreen: false,
  wantsFrame: false,
  ...(parent === undefined ? {} : { parent }),
});

it('takes the size that a dialog has at once, and lets a window wait for its answer', () => {
  let windows = [client(1, 800, 600)];
  const bridge = new WindowBridge(
    { state: () => ({ windows }), place: () => undefined } as Partial<WindowsPort> as WindowsPort,
    { ownerOf: () => 'notes' } as Partial<AppsPort> as AppsPort,
    () => 1000,
  );
  let state = createDesktop([
    {
      id: 'one',
      frame: { x: 0, y: 0, width: 1536, height: 960 },
      insets: { top: 30, bottom: 80, left: 0, right: 0 },
      scale: 1,
    },
  ]);
  state = bridge.pull(state);
  windows = [...windows, client(2, 200, 120, 1)];
  state = bridge.pull(state);
  expect(state.windows[2]).toMatchObject({ parent: 1 });
  windows = [client(1, 800, 600), client(2, 420, 560, 1)];
  state = bridge.pull(state);
  expect(state.windows[2]?.rect).toMatchObject({ width: 420, height: 560 });
});
