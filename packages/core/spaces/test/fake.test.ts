/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { createFakeCompositor } from '../src/fake.js';

describe('createFakeCompositor', () => {
  it('has windows that do what they are asked', () => {
    const compositor = createFakeCompositor({ width: 1000, height: 700 });
    const first = compositor.open({ title: 'One', width: 300, height: 200 });
    const second = compositor.open({ title: 'Two' });
    const window = (id: number) => compositor.state().windows.find((entry) => entry.id === id);
    expect(window(first)?.focused).toBe(false);
    compositor.minimize(second);
    compositor.focus(first);
    expect(compositor.state().windows.map(({ id }) => id)).toEqual([second, first]);
    compositor.place(first, 5, 6);
    compositor.maximize(first, true);
    expect(window(first)).toMatchObject({ x: 0, width: 1000, height: 700 });
    compositor.maximize(first, false);
    expect(window(first)).toMatchObject({ x: 5, y: 6, width: 300, height: 200 });
    compositor.focus(second);
    expect(window(second)).toMatchObject({ minimized: false, focused: true });
    compositor.close(second);
    expect(window(second)).toBeUndefined();
  });

  it('skips subscriber notifications when place or resize produces the same rounded geometry', () => {
    const compositor = createFakeCompositor({ width: 1000, height: 700 });
    const id = compositor.open({ title: 'Drag', x: 100, y: 120, width: 300, height: 200 });
    let notifications = 0;
    const stop = compositor.subscribe(() => {
      notifications += 1;
    });

    compositor.place(id, 100.2, 119.8);
    compositor.resize(id, 300.4, 199.7);
    expect(notifications).toBe(0);

    compositor.place(id, 101, 120);
    compositor.resize(id, 310, 200);
    expect(notifications).toBe(2);
    stop();
  });
});
