/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { checkProfile, repairProfile } from '../../src/core/icc/check.js';
import { md5 } from '../../src/core/icc/digest.js';
import { pressLab, pressProfile } from '../../src/core/icc/press.js';
import { Profile } from '../../src/core/icc/profile.js';
import { curveBack, curveValue, type IccCurve } from '../../src/core/icc/tags.js';
import { waysOf } from '../../src/core/icc/transform.js';
import { displayProfile, grayProfile } from '../../src/core/icc/write.js';
import type { Triple } from '../../src/core/color/matrix.js';
import {
  difference,
  fromHex,
  hslToRgb,
  labToXyz,
  RGB_SPACES,
  rgbToHsl,
  rgbToXyz,
  toHex,
  xyzToLab,
  xyzToRgb,
  type RgbSpaceId,
} from '../../src/core/color/spaces.js';

const IDS = Object.keys(RGB_SPACES).filter((id): id is RgbSpaceId => id in RGB_SPACES);
const COLOR: Triple = [0.2, 0.5, 0.8];
const near = (value: readonly number[], places = 3) =>
  value.map((one) => expect.closeTo(one, places));
const hex = (bytes: Uint8Array) =>
  [...bytes].map((one) => one.toString(16).padStart(2, '0')).join('');

describe('the spaces of colours', () => {
  it('come back from every space as they went', () => {
    for (const id of IDS) expect(xyzToRgb(id, rgbToXyz(id, COLOR)), id).toEqual(near(COLOR));
    expect(labToXyz(xyzToLab([0.2, 0.3, 0.1]))).toEqual(near([0.2, 0.3, 0.1]));
    expect(hslToRgb(rgbToHsl(COLOR))).toEqual(near(COLOR));
  });
  it('are where others measure them', () => {
    // As ColorSync counts it, with the profiles that come with macOS.
    expect(xyzToLab(rgbToXyz('srgb', COLOR))).toEqual(near([51.54, -3.65, -47.25], 1));
    expect(xyzToLab(rgbToXyz('p3', COLOR))).toEqual(near([51.42, -7.84, -51], 1));
    expect(xyzToLab(rgbToXyz('adobe', COLOR))).toEqual(near([49.97, -13.25, -52.01], 1));
    expect(xyzToLab(rgbToXyz('rec2020', COLOR))).toEqual(near([54.04, -26.86, -50.48], 1));
  });
  it('read and write what the web calls colours', () => {
    expect(toHex([1, 0.5, 0])).toBe('#ff8000');
    expect(fromHex('#F80')).toEqual(near([1, 0.533, 0]));
    expect(fromHex('nothing')).toBeNull();
  });
});

describe('a colour profile', () => {
  it('has a digest that others count too', () => {
    expect(hex(md5(new TextEncoder().encode('abc')))).toBe('900150983cd24fb0d6963f7d28e17f72');
    expect(hex(md5(new Uint8Array(0)))).toBe('d41d8cd98f00b204e9800998ecf8427e');
  });
  it('of a display is written and read again', () => {
    for (const id of IDS) {
      const bytes = displayProfile(RGB_SPACES[id]);
      expect(checkProfile(bytes), id).toEqual([]);
      const profile = new Profile(bytes);
      expect(profile.text('desc')).toBe(RGB_SPACES[id].name);
      const { toLab, fromLab } = waysOf(profile);
      const lab = toLab?.(COLOR) ?? [0, 0, 0];
      expect(difference(lab, xyzToLab(rgbToXyz(id, COLOR))), id).toBeLessThan(0.05);
      expect(fromLab?.(lab), id).toEqual(near(COLOR));
    }
  });
  it('of greys has no colour', () => {
    const { toLab, fromLab } = waysOf(new Profile(grayProfile('Gray', 2.2)));
    const lab = toLab?.([0.5]) ?? [0, 9, 9];
    expect(lab).toEqual(near([53.78, 0, 0], 1));
    expect(fromLab?.(lab)).toEqual(near([0.5]));
  });
  it('of a press goes there and back, and has white paper but for the absolute intent', () => {
    const bytes = pressProfile('Press');
    expect(checkProfile(bytes)).toEqual([]);
    const profile = new Profile(bytes);
    const { toLab, fromLab } = waysOf(profile);
    for (const lab of [
      [50, 0, 0],
      [80, -20, 30],
      [40, 40, 20],
    ] as const) {
      const inks = fromLab?.(lab) ?? [];
      expect(difference(toLab?.(inks) ?? [0, 0, 0], lab)).toBeLessThan(3);
      expect(difference(pressLab(inks), lab)).toBeLessThan(3);
    }
    expect(toLab?.([0, 0, 0, 0])).toEqual(near([100, 0, 0], 1));
    expect(waysOf(profile, 'absolute').toLab?.([0, 0, 0, 0])[0]).toBeCloseTo(95, 0);
  });
  it('has curves that go back the way they came', () => {
    const curves: readonly IccCurve[] = [
      { kind: 'points', points: [] },
      { kind: 'points', points: [0, 0.1, 0.5, 1] },
      { kind: 'formula', type: 0, numbers: [2.2] },
      { kind: 'formula', type: 1, numbers: [2, 0.9, 0.1] },
      { kind: 'formula', type: 2, numbers: [2, 0.8, 0.1, 0.05] },
      { kind: 'formula', type: 3, numbers: [2.4, 0.9479, 0.0521, 0.0774, 0.04045] },
      { kind: 'formula', type: 4, numbers: [2.4, 0.9, 0.05, 0.07, 0.04, 0.01, 0.01] },
    ];
    for (const curve of curves)
      expect(curveBack(curve, curveValue(curve, 0.6)), JSON.stringify(curve)).toBeCloseTo(0.6, 3);
  });
});

describe('First Aid for profiles', () => {
  const GOOD = displayProfile(RGB_SPACES.srgb);
  const spoiled = (work: (view: DataView, bytes: Uint8Array) => void, more = 0) => {
    const bytes = new Uint8Array(GOOD.length + more);
    bytes.set(GOOD);
    work(new DataView(bytes.buffer), bytes);
    return bytes;
  };
  const texts = (bytes: Uint8Array) => checkProfile(bytes).map(({ text }) => text);

  it('puts right what can be, and changes no colour', () => {
    const bytes = spoiled((view) => {
      view.setUint32(64, 9);
      view.setUint32(68, 0);
      view.setUint8(110, 1);
      view.setUint32(new Profile(GOOD).tags[4]?.at ?? 0, 0x58595a20);
      view.setUint32((new Profile(GOOD).tags[4]?.at ?? 0) + 4, 7);
    }, 3);
    expect(texts(bytes)).toEqual([
      'File length is not padded to a multiple of four.',
      'File length is different than length in profile header.',
      'Header rendering intent is not correct.',
      'Header white point is not D50.',
      'Header message digest (MD5) is not correct.',
      'Header padding is not null.',
      'Tag reserved field is not zero.',
    ]);
    expect(checkProfile(bytes).every(({ can }) => can)).toBe(true);
    const fixed = repairProfile(bytes);
    expect(checkProfile(fixed)).toEqual([]);
    expect(waysOf(new Profile(fixed)).toLab?.(COLOR)).toEqual(
      waysOf(new Profile(GOOD)).toLab?.(COLOR),
    );
  });
  it('says what is lost', () => {
    const cut = GOOD.slice(0, GOOD.length - 40);
    expect(checkProfile(cut)).toContainEqual({
      text: 'File length is different than length in profile header.',
      can: false,
    });
    expect(texts(cut)).toContain('Data overruns tag length.');
    const renamed = spoiled((_, bytes) => bytes.set([120, 120, 120, 120], 132));
    expect(checkProfile(renamed)).toContainEqual({
      text: 'Required tag is not present.',
      tag: 'desc',
      can: false,
    });
    expect(texts(new Uint8Array(20))).toEqual(['The profile is invalid.']);
    expect(texts(new TextEncoder().encode('x'.repeat(400)))).toEqual(['The profile is invalid.']);
  });
});
