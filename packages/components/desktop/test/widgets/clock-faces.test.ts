/* SPDX-License-Identifier: Apache-2.0 */
import { describe, expect, it } from 'vitest';
import { sweepStepMs } from '../../src/widgets/builtin/clock-hands.js';
import { resolveDialSpec } from '../../src/widgets/builtin/clock-faces.js';

describe('macOS-inspired clock faces', () => {
  for (const mono of [false, true]) {
    for (const dark of [false, true]) {
      it(`keeps I, II and III distinct (mono=${mono}, dark=${dark})`, () => {
        const params = { isDay: !dark, hour: 12, dark, mono, compact: false };
        const one = resolveDialSpec('mac-i', params);
        const two = resolveDialSpec('mac-ii', params);
        const three = resolveDialSpec('mac-iii', params);
        expect(one.shape).toBe('circle');
        expect(one.labels).toContain('12');
        expect(two.shape).toBe('circle');
        expect(two.labels).toHaveLength(0);
        expect(three.shape).toBe('squircle');
        expect(three.labels.filter(Boolean)).toEqual(['12', '3', '6', '9']);
      });
    }
  }
  it('lets glass show through the colour Clock III face', () => {
    const spec = resolveDialSpec('mac-iii', {
      isDay: true,
      hour: 12,
      dark: false,
      mono: false,
      compact: false,
    });
    expect(spec.canvas.bgTop).toContain('rgba');
  });
});

it('keeps California monochrome in light and dark', () => {
  for (const dark of [false, true]) {
    const spec = resolveDialSpec('california', {
      isDay: !dark,
      hour: 12,
      dark,
      mono: false,
      compact: false,
    });
    const colors = [
      spec.canvas.bgTop,
      spec.canvas.bgBottom,
      spec.canvas.bgEdge,
      spec.canvas.tickMajor,
      spec.canvas.numeralColor,
      spec.canvas.accentColor,
      spec.hands.light,
      spec.hands.shade,
      spec.hands.second,
      spec.hands.capOuter,
      spec.hands.capInner,
    ];
    for (const color of colors) expect(color).toMatch(/^#([0-9a-f]{2})\1\1$/i);
    for (const color of [spec.canvas.tickMinor, spec.canvas.hairline])
      expect(color).toMatch(/^rgba\((\d+),\1,\1,/);
  }
});

it('paces idle clock requests using actual hand length and dial size', () => {
  expect(sweepStepMs(170, 60000, 'needle')).toBe(62.5);
  expect(sweepStepMs(0, 60000, 'ring')).toBe(62.5);
  const wide = sweepStepMs(340, 60000, 'counterweight');
  expect((wide * 2 * Math.PI * 340 * 0.42) / 60000).toBeCloseTo(0.5);
  expect(sweepStepMs(340, 60000, 'lollipop')).toBeGreaterThan(wide);
});
