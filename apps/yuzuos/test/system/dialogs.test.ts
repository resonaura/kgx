/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { expect, it } from 'vitest';
import { createValue } from '@kgx/desktop';
import type { ClientWindowState, Compositor } from '@kgx/spaces';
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
