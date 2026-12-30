/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { expect, it } from 'vitest';
import type { Compositor, CompositorInputConfig } from '@kgx/spaces';
import { createInputPort } from '../../src/services/system/drm.js';

const compositorOf = (told: CompositorInputConfig[]): Compositor =>
  ({
    state: () => ({ backend: 'drm' }),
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
