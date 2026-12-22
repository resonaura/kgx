/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import {
  createAdaptiveEnvironment,
  nearestRemoteTarget,
  nextRemoteTarget,
  viewingUnit,
  type RemoteTarget,
} from '../src/index.js';

const box = (id: string, x: number, y: number, width = 100, height = 60): RemoteTarget<string> => ({
  id,
  x,
  y,
  width,
  height,
});

/** Tabs, a row of three, and a row that is shorter and set in. */
const tabs = [box('home', 300, 10, 60, 30), box('rooms', 370, 10, 60, 30)];
const first = [box('a', 40, 80), box('b', 160, 80), box('c', 280, 80)];
const second = [box('d', 80, 160), box('e', 200, 160)];
const all = [...tabs, ...first, ...second];
const from = (id: string) => all.find((target) => target.id === id)!;
const go = (id: string, direction: 'up' | 'down' | 'left' | 'right') =>
  nextRemoteTarget(
    from(id),
    direction,
    all.filter((target) => target.id !== id),
  );

describe('where an arrow of the remote leads', () => {
  it('walks a row and stops at its ends', () => {
    expect(go('a', 'right')).toBe('b');
    expect(go('b', 'left')).toBe('a');
    expect(go('d', 'right')).toBe('e');
    expect(nextRemoteTarget(from('b'), 'right', first.slice(0, 2))).toBeUndefined();
  });

  it('stays at the end of a short row, though the one above goes on', () => {
    expect(go('e', 'right')).toBeUndefined();
    expect(nextRemoteTarget(box('end', 160, 160), 'right', first)).toBeUndefined();
  });

  it('goes to the row above and below, and takes the card that is most in line', () => {
    expect(go('a', 'down')).toBe('d');
    expect(go('b', 'down')).toBe('e');
    expect(go('e', 'up')).toBe('b');
    expect(go('c', 'up')).toBe('home');
  });

  it('reaches what is set aside when nothing is straight ahead', () => {
    expect(go('a', 'up')).toBe('home');
    expect(nextRemoteTarget(box('x', 600, 80), 'down', second)).toBe('e');
  });

  it('comes back the way it went', () => {
    for (const { id } of first) {
      const down = go(id, 'down');
      expect(down).toBeDefined();
      expect(first.map((target) => target.id)).toContain(go(down!, 'up'));
    }
  });

  it('is not confused by a card that has grown under the focus', () => {
    const lifted = box('b', 157, 78, 106, 64);
    expect(nextRemoteTarget(lifted, 'right', [from('a'), from('c'), ...second])).toBe('c');
    expect(nextRemoteTarget(lifted, 'left', [from('a'), from('c'), ...second])).toBe('a');
  });

  it('finds the nearest when a card is gone', () => {
    expect(nearestRemoteTarget(from('b'), [from('a'), from('e'), from('home')])).toBe('e');
    expect(nearestRemoteTarget(from('b'), [])).toBeUndefined();
  });
});

it('draws the same picture on every TV, whatever it calls its size', () => {
  const unit = (width: number, height: number) =>
    viewingUnit(createAdaptiveEnvironment({ window: { width, height }, device: 'tv' }));
  expect(unit(960, 540)).toBe(1);
  expect(unit(1920, 1080)).toBe(2);
  // A window that is not as wide as a TV keeps its cards in sight.
  expect(unit(1024, 1080)).toBeCloseTo(1024 / 960);
});
