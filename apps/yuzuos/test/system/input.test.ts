/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { expect, it } from 'vitest';
import { createValue, SETTINGS, WISHES, type SettingsState } from '@kgx/desktop';
import type { Compositor, CompositorInputConfig } from '@kgx/spaces';
import { createInputPort, followPointerSettings } from '../../src/services/system/drm.js';

const compositorOf = (told: CompositorInputConfig[], backend: 'drm' | 'winit' = 'drm'): Compositor =>
  ({
    state: () => ({ backend }),
    configureInput: (config: CompositorInputConfig) => void told.push(config),
  }) as Partial<Compositor> as Compositor;

it('shows the sources and keeps the Latin one first for the keys of menus', () => {
  const told: CompositorInputConfig[] = [];
  const input = createInputPort(compositorOf(told));
  input.configure?.(['ua', 'us']);
  expect(input.state()).toMatchObject([
    { id: 'ua', short: 'UA', selected: true },
    { id: 'us', selected: false },
  ]);
  expect(told.at(-1)).toEqual({ keyboardLayout: 'us,ua', keyboardGroup: 1 });
  input.select('us');
  expect(told.at(-1)).toEqual({ keyboardLayout: 'us,ua', keyboardGroup: 0 });
  input.configure?.(['ru', 'us']);
  expect(input.state().find(({ selected }) => selected)?.id).toBe('us');
});

it('adds a Latin layout that the person does not see where there is none', () => {
  const told: CompositorInputConfig[] = [];
  const input = createInputPort(compositorOf(told));
  input.configure?.(['ru']);
  expect(input.state()).toHaveLength(1);
  expect(told.at(-1)).toEqual({ keyboardLayout: 'us,ru', keyboardGroup: 1 });
});

it('syncs mouse and trackpad settings live to DRM compositor and ignores unrelated changes', () => {
  const told: CompositorInputConfig[] = [];
  const port = createValue<SettingsState>(SETTINGS);
  const stop = followPointerSettings({ port, compositor: compositorOf(told) });

  expect(told).toHaveLength(1);
  expect(told[0]).toMatchObject({
    naturalScroll: true,
    mouseNaturalScroll: false,
    mouseScrollFactor: 1,
    doubleClickMs: 500,
  });

  // Unrelated setting change should not resend input config.
  port.set((prev) => ({ ...prev, wishes: { ...prev.wishes, dark: !prev.wishes.dark } }));
  expect(told).toHaveLength(1);

  // Updating mouse settings sends the updated libinput payload immediately.
  port.set((prev) => ({
    ...prev,
    wishes: {
      ...prev.wishes,
      mouse: { ...WISHES.mouse, naturalScroll: true, scrollingSpeed: 1.8, acceleration: 'flat' },
    },
  }));
  expect(told).toHaveLength(2);
  expect(told[1]).toMatchObject({
    naturalScroll: true,
    mouseNaturalScroll: true,
    mouseScrollFactor: 1.8,
    mouseAccelFlat: true,
  });

  // Switching keyboard style between control and command updates compositor live.
  port.set((prev) => ({ ...prev, wishes: { ...prev.wishes, keyboard: 'command' } }));
  expect(told).toHaveLength(3);
  expect(told[2]).toMatchObject({ keyStyle: 'command' });
  port.set((prev) => ({ ...prev, wishes: { ...prev.wishes, keyboard: 'control' } }));
  expect(told).toHaveLength(4);
  expect(told[3]).toMatchObject({ keyStyle: 'control' });

  stop();
  port.set((prev) => ({
    ...prev,
    wishes: { ...prev.wishes, trackpad: { ...WISHES.trackpad, tapToClick: false } },
  }));
  expect(told).toHaveLength(4);
});

it('skips pointer settings sync outside the native DRM backend', () => {
  const told: CompositorInputConfig[] = [];
  const port = createValue<SettingsState>(SETTINGS);
  const stop = followPointerSettings({ port, compositor: compositorOf(told, 'winit') });
  expect(told).toHaveLength(0);
  stop();
});
