/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { expect, it } from 'vitest';
import { createValue, type AppsPort, type WindowsPort } from '@kgx/desktop';
import { px } from '@kgx/ir';
import {
  createDesktop,
  loadDesktop,
  openWindow,
  resizeWindow,
  saveDesktop,
  type ClientWindowState,
  type Compositor,
} from '@kgx/spaces';
import { WindowBridge } from '../../../../packages/components/desktop/src/core/bridge.js';
import { stripIndependentDialogLimits } from '../../../../packages/components/ui/src/primitives/kit/popup/dialog-surface.js';
import { createSystemWindowsPort } from '../../src/apps/windows.js';

const windowOf = (id: number, appId: string, focused = false): ClientWindowState => ({
  id,
  kind: 'wayland',
  title: appId,
  appId,
  x: 0,
  y: 0,
  width: 600,
  height: 400,
  focused,
  minimized: false,
  maximized: false,
  fullscreen: false,
  wantsFrame: true,
});
const NOTES = 'org.example.notes';

function shell(first: readonly ClientWindowState[]) {
  const windows = createValue({ windows: first });
  const port = createSystemWindowsPort({
    compositor: { state: windows.state, subscribe: windows.subscribe } as Compositor,
    programs: () => [],
    owner: (appId) => (appId ?? '').replace(/\.dialog$/, ''),
    ownerOf: ({ appId }) => appId ?? '',
  });
  return {
    parent: (id: number) => port.state().windows.find((one) => one.id === id)?.parent,
    set: (next: readonly ClientWindowState[]) => windows.set(() => ({ windows: next })),
  };
}

it('opens a dialog over the window of its program that was in front, and leaves it there', () => {
  const [one, two, other] = [
    windowOf(1, NOTES, true),
    windowOf(2, NOTES),
    windowOf(3, 'org.example.mail'),
  ];
  const { parent, set } = shell([one, two, other]);
  const dialog = windowOf(4, `${NOTES}.dialog`);
  set([one, two, other, dialog]);
  expect(parent(4)).toBe(1);
  expect(parent(1)).toBeUndefined();
  set([{ ...one, focused: false }, { ...two, focused: true }, other, dialog]);
  expect(parent(4)).toBe(1);
  set([two, other, dialog]);
  expect(parent(4)).toBeUndefined();
});

it('leaves a dialog alone whose program has no window', () => {
  const { parent } = shell([windowOf(3, 'org.example.mail'), windowOf(4, `${NOTES}.dialog`)]);
  expect(parent(4)).toBeUndefined();
});

it('strips explicit outer width/height caps when a dialog renders in its own window', () => {
  const stripped = stripIndependentDialogLimits({
    layout: { maxWidth: px(500), maxHeight: px(320), width: px(500), gap: px(12) },
  });
  expect(stripped?.layout?.maxWidth).toBeUndefined();
  expect(stripped?.layout?.maxHeight).toBeUndefined();
  expect(stripped?.layout?.width).toBeUndefined();
  expect(stripped?.layout?.gap).toEqual(px(12));
});

it('does not inherit saved main-window geometry when opening a floating dialog', () => {
  const screen = {
    id: 'main',
    frame: { x: 0, y: 0, width: 1440, height: 900 },
    insets: { top: 28, right: 0, bottom: 72, left: 0 },
    scale: 1,
  };
  let state = createDesktop([screen]);
  state = openWindow(state, { id: 1, app: NOTES, title: 'Notes', width: 960, height: 700 });
  const saved = saveDesktop(state);
  const restored = loadDesktop(saved, [screen]);
  const withDialog = openWindow(restored, {
    id: 2,
    app: NOTES,
    title: 'Notes',
    width: 340,
    height: 240,
    dialog: true,
  });
  expect(withDialog.windows[2]?.rect.width).toBe(340);
  expect(withDialog.windows[2]?.rect.height).toBe(240);
});

it('accepts dialog self-resize immediately without letting stale commits revert user resizes', () => {
  const screen = {
    id: 'main',
    frame: { x: 0, y: 0, width: 1440, height: 900 },
    insets: { top: 28, right: 0, bottom: 72, left: 0 },
    scale: 1,
  };
  let now = 1000;
  const mainWin = windowOf(1, NOTES, true);
  const dialogWin: ClientWindowState = {
    ...windowOf(2, `${NOTES}.dialog`, false),
    width: 340,
    height: 240,
    wantsFrame: false,
    parent: 1,
  };
  const live = createValue({ windows: [mainWin, dialogWin] });
  const resized: Array<{ id: number; w: number; h: number }> = [];
  const windowsPort: WindowsPort = {
    shortcuts: () => () => undefined,
    stop: () => undefined,
    state: live.state,
    subscribe: live.subscribe,
    place: () => undefined,
    resize: (id: number, w: number, h: number) => void resized.push({ id, w, h }),
    focus: () => undefined,
    blur: () => undefined,
    maximize: () => undefined,
    minimize: () => undefined,
    close: () => undefined,
    content: () => null,
  };
  const appsPort: AppsPort = {
    state: () => ({ installed: [], running: [] }),
    subscribe: () => () => undefined,
    launch: () => undefined,
    quit: () => undefined,
    ownerOf: (w: ClientWindowState) => (w.appId ?? '').replace(/\.dialog$/, ''),
    icon: () => undefined,
  };
  const bridge = new WindowBridge(windowsPort, appsPort, () => now);
  let state = bridge.pull(createDesktop([screen]));
  expect(state.windows[2]?.rect.height).toBe(240);

  // Dialog grows itself to fit its content before any user resize.
  live.set(() => ({ windows: [mainWin, { ...dialogWin, height: 420 }] }));
  state = bridge.pull(state);
  expect(state.windows[2]?.rect.height).toBe(420);

  // User manually widens the dialog window; a stale older commit within ANSWER_MS must not revert it.
  const widened = resizeWindow(state, 2, 'e', 200, 0, { plain: true });
  bridge.push(state, widened);
  expect(resized.at(-1)).toEqual({ id: 2, w: 540, h: 420 });
  now += 50;
  live.set(() => ({ windows: [mainWin, { ...dialogWin, width: 340, height: 421 }] }));
  const afterStale = bridge.pull(widened);
  expect(afterStale.windows[2]?.rect.width).toBe(540);
});
