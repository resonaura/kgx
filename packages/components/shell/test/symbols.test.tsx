// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { signalBars, VolumeIcon, WifiIcon } from '../src/index.js';
import { RESTING, waveLevels } from '../src/symbols.js';
import { screen, type Screen } from './fixtures/screen.js';

let shown: Screen | undefined;
afterEach(() => shown?.close());

/** How plainly each layer of a symbol shows, by its name. */
const layers = (kind: string): Record<string, number> =>
  Object.fromEntries(
    (shown?.all(`[data-kgx-kind^="${kind}-"]`) ?? []).map((layer) => [
      (layer.dataset.kgxKind ?? '').slice(kind.length + 1),
      Number(layer.style.opacity),
    ]),
  );

describe('the signal of a network', () => {
  it('fills as many bars as it reaches', () => {
    expect([0, 10, 50, 80].map(signalBars)).toEqual([0, 1, 2, 3]);
    shown = screen(<WifiIcon strength={50} />);
    expect(layers('wifi')).toEqual({ 'bar-1': 1, 'bar-2': 1, 'bar-3': RESTING, off: 0 });
  });

  it('is struck out when the network is off', () => {
    shown = screen(<WifiIcon off />);
    expect(layers('wifi')).toEqual({ 'bar-1': 0, 'bar-2': 0, 'bar-3': 0, off: 1 });
  });
});

describe('the volume', () => {
  it('fills its waves one after another', () => {
    expect(waveLevels(0)).toEqual([RESTING, RESTING, RESTING]);
    const [first, second, third] = waveLevels(50);
    expect(first).toBe(1);
    expect(second).toBeGreaterThan(RESTING);
    expect(second).toBeLessThan(1);
    expect(third).toBe(RESTING);
    expect(waveLevels(100)).toEqual([1, 1, 1]);
  });

  it('is struck out in silence, but not at the end of a slider', () => {
    shown = screen(<VolumeIcon level={0} />);
    expect(layers('volume')).toEqual({ body: 0, 'wave-1': 0, 'wave-2': 0, 'wave-3': 0, off: 1 });
    shown.render(<VolumeIcon level={0} plain />);
    expect(layers('volume')).toEqual({ body: 1, 'wave-1': 0, 'wave-2': 0, 'wave-3': 0, off: 0 });
  });
});
