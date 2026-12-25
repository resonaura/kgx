/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  createDesktop,
  openWindow,
  type DesktopSettings,
  type DesktopState,
  type OpenedWindow,
  type Rect,
  type Screen,
} from '../src/index.js';

export const ONE: Screen = {
  id: 'one',
  frame: { x: 0, y: 0, width: 1440, height: 900 },
  insets: { top: 30, bottom: 70, left: 0, right: 0 },
  scale: 2,
};
export const TWO: Screen = {
  id: 'two',
  frame: { x: 1440, y: 0, width: 1000, height: 800 },
  insets: { top: 30, bottom: 0, left: 0, right: 0 },
  scale: 1.5,
};

export const desk = (
  settings: Partial<DesktopSettings> = {},
  screens: readonly Screen[] = [ONE],
): DesktopState => createDesktop(screens, { gap: 0, magnetic: false, ...settings });

/** Opens windows 1, 2, 3… of the programs named, each 400 by 300. */
export const open = (
  state: DesktopState,
  apps: readonly string[],
  more: Partial<OpenedWindow> = {},
): DesktopState =>
  apps.reduce((next, app) => {
    const id = Math.max(0, ...next.order) + 1;
    return openWindow(next, { id, app, title: `${app} ${id}`, width: 400, height: 300, ...more });
  }, state);

export const rectOf = (state: DesktopState, id: number): Rect | undefined =>
  state.windows[id]?.rect;
