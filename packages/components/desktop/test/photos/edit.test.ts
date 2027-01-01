/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { PhotoDesk } from '../../src/programs/photos/desk.js';
import { editFrom, editInto } from '../../src/programs/photos/library/edits.js';
import { pullShaped, shapedCrop } from '../../src/programs/viewer/crop.js';
import { withoutSpots } from '../../src/programs/viewer/grade/heal.js';
import { DEFAULT_PHOTO_EDIT, gradeImagePixels } from '../../src/programs/viewer/index.js';
import { mirrored, quarterTurned } from '../../src/programs/viewer/markup/turns.js';
import { leanBack, leanForth } from '../../src/programs/viewer/select/lean.js';
import { placeInSource, placeOnPicture } from '../../src/programs/viewer/select/place.js';
import type { ImageTransform, MarkupPoint } from '../../src/programs/viewer/types.js';

const WIDE = 120;
const HIGH = 80;
type Rgb = readonly [number, number, number];

function picture(color: (x: number, y: number) => Rgb) {
  const pixels = new Uint8ClampedArray(WIDE * HIGH * 4);
  for (let y = 0; y < HIGH; y += 1)
    for (let x = 0; x < WIDE; x += 1) pixels.set([...color(x, y), 255], (y * WIDE + x) * 4);
  return { width: WIDE, height: HIGH, pixels };
}
const at = (pixels: ArrayLike<number>, x: number, y: number): Rgb => {
  const from = (y * WIDE + x) * 4;
  return [pixels[from] ?? 0, pixels[from + 1] ?? 0, pixels[from + 2] ?? 0];
};
const slope = (x: number): Rgb => [60 + x, 90 + x / 2, 150];
const isSpot = (x: number, y: number): boolean => Math.hypot(x - 60, y - 40) < 6;

function deskWith(color: (x: number, y: number) => Rgb): PhotoDesk {
  const desk = new PhotoDesk(async () => new Uint8Array());
  desk.set({ kind: 'image', activeId: 'one', bitmap: picture(color) });
  return desk;
}
const turnedBy = (patch: Partial<ImageTransform>): ImageTransform => ({
  ...DEFAULT_PHOTO_EDIT.transform,
  ...patch,
});
const near = (a: MarkupPoint, b: MarkupPoint): void => {
  expect(a.x).toBeCloseTo(b.x, 6);
  expect(a.y).toBeCloseTo(b.y, 6);
};

describe('the brush that takes away', () => {
  it('covers a spot with what is around it, and leaves the rest alone', () => {
    const desk = deskWith((x, y) => (isSpot(x, y) ? [255, 0, 0] : slope(x)));
    desk.heal([{ x: 0.5, y: 0.5 }], 9 / WIDE);
    const { bitmap, photoEdit } = desk.state();
    const healed = withoutSpots(bitmap!.pixels, WIDE, HIGH, photoEdit.retouch);
    for (const [x, y] of [
      [60, 40],
      [57, 42],
      [63, 38],
    ] as const)
      at(healed, x, y).forEach((value, channel) =>
        expect(Math.abs(value - (slope(x)[channel] ?? 0))).toBeLessThan(9),
      );
    expect(at(healed, 20, 20)).toEqual(at(bitmap!.pixels, 20, 20));
    expect(at(bitmap!.pixels, 60, 40)).toEqual([255, 0, 0]);
  });

  it('is undone a stroke at a time', () => {
    const desk = deskWith(slope);
    desk.heal([{ x: 0.3, y: 0.5 }], 0.05);
    desk.heal([{ x: 0.7, y: 0.5 }], 0.05);
    desk.undo();
    expect(desk.state().photoEdit.retouch).toHaveLength(1);
  });
});

describe('white balance by hand', () => {
  it('turns what was pointed at grey, also in a photo that is made brighter', () => {
    const desk = deskWith(() => [150, 128, 110]);
    desk.adjust({ exposure: 12, contrast: 10 });
    desk.balance({ x: 0.4, y: 0.4 });
    const { bitmap, photoEdit } = desk.state();
    const [r, g, b] = at(gradeImagePixels(bitmap!.pixels, WIDE, HIGH, photoEdit).pixels, 40, 40);
    expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThanOrEqual(3);
  });

  it('knows no colour in grey', () => {
    expect(deskWith(() => [90, 90, 90]).hueAt({ x: 0.5, y: 0.5 })).toBeNull();
    expect(deskWith(() => [30, 200, 30]).hueAt({ x: 0.5, y: 0.5 })).toBeCloseTo(120);
  });
});

describe('a photo that leans', () => {
  it('has every place where it is found again', () => {
    const lean = { vertical: 30, horizontal: -18 };
    for (const point of [
      { x: 0, y: 0 },
      { x: 0.2, y: 0.9 },
      { x: 1, y: 0.4 },
    ])
      near(leanForth(leanBack(point, lean), lean), point);
    const all = turnedBy({ ...lean, straighten: 7, rotation: 90, flipH: true });
    const size = { width: WIDE, height: HIGH };
    near(placeOnPicture(size, all)(placeInSource(size, all)({ x: 0.3, y: 0.7 })), {
      x: 0.3,
      y: 0.7,
    });
  });

  it('leaves no corner empty', () => {
    for (const vertical of [-45, 45])
      for (const [x, y] of [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
      ] as const) {
        const from = leanBack({ x, y }, { vertical, horizontal: 45 });
        expect(Math.min(from.x, from.y)).toBeGreaterThanOrEqual(-1e-9);
        expect(Math.max(from.x, from.y)).toBeLessThanOrEqual(1 + 1e-9);
      }
  });

  it('leans the other way in a mirror, and to its side after a turn', () => {
    const edit = {
      ...DEFAULT_PHOTO_EDIT,
      transform: turnedBy({ vertical: 10, horizontal: 5, straighten: 3 }),
    };
    expect(mirrored(edit, 'h').transform).toMatchObject({
      flipH: true,
      vertical: 10,
      horizontal: -5,
      straighten: -3,
    });
    const round = ([90, 90, 90, 90] as const).reduce(quarterTurned, edit);
    expect(round.transform).toEqual(edit.transform);
    const size = { width: WIDE, height: HIGH };
    // The same place of the photo is seen in the mirror across from where it was.
    const only = { ...edit, transform: turnedBy({ horizontal: 20, straighten: 4 }) };
    const { x, y } = placeInSource(size, only.transform)({ x: 0.2, y: 0.3 });
    near(placeInSource(size, mirrored(only, 'h').transform)({ x: 0.8, y: 0.3 }), { x, y });
  });
});

describe('a frame that keeps its shape', () => {
  it('stays in the photo and in its shape, wherever it is pulled', () => {
    const start = shapedCrop({ x: 0, y: 0, width: 1, height: 1 }, 1.5);
    expect(start.width / start.height).toBeCloseTo(1.5);
    for (const x of [-1, 0, 1] as const)
      for (const y of [-1, 0, 1] as const) {
        if (x === 0 && y === 0) continue;
        for (const to of [
          { x: -1, y: 2 },
          { x: 0.5, y: 0.45 },
          { x: 2, y: -1 },
        ]) {
          const frame = { x: 0.2, y: 0.3, width: 0.45, height: 0.3 };
          const got = pullShaped(frame, { kind: 'sides', x, y }, { x: 0.4, y: 0.4 }, to, 1.5);
          expect(got.width / got.height).toBeCloseTo(1.5);
          expect(Math.min(got.x, got.y)).toBeGreaterThanOrEqual(-1e-9);
          expect(Math.max(got.x + got.width, got.y + got.height)).toBeLessThanOrEqual(1 + 1e-9);
        }
      }
  });

  it('cuts nothing off when it is as large as the photo, and is kept once when it is not', () => {
    const desk = deskWith(slope);
    desk.frame();
    desk.keepCrop();
    expect(desk.state().canUndo).toBe(false);
    desk.frame();
    desk.shape(1);
    desk.keepCrop();
    const { crop } = desk.state().photoEdit.transform;
    expect((crop!.width * WIDE) / (crop!.height * HIGH)).toBeCloseTo(1);
    desk.frame();
    desk.keepCrop();
    desk.undo();
    expect(desk.state().photoEdit.transform.crop).toBeNull();
  });
});

describe('an edit that is kept', () => {
  it('comes back with strokes and lean, and one from before them changes nothing new', () => {
    const desk = deskWith(slope);
    desk.heal([{ x: 0.3, y: 0.5 }], 0.05);
    desk.lean('vertical', 12, true);
    desk.adjust({ light: 20, cast: 15 });
    const { photoEdit } = desk.state();
    expect(editFrom(JSON.parse(JSON.stringify(editInto(photoEdit))))).toEqual(photoEdit);
    const old = editFrom({ preset: 'vivid', transform: { rotation: 90 } });
    expect(old).toMatchObject({ retouch: [], transform: { vertical: 0, horizontal: 0 } });
    expect(old?.adjustments).toEqual(DEFAULT_PHOTO_EDIT.adjustments);
  });

  it('gives its colours to another photo, and leaves the frame and the strokes of that one', () => {
    const desk = deskWith(slope);
    desk.heal([{ x: 0.3, y: 0.5 }], 0.05);
    const own = desk.state().photoEdit.retouch;
    desk.paste({ ...DEFAULT_PHOTO_EDIT, preset: 'noir', transform: turnedBy({ rotation: 180 }) });
    expect(desk.state().photoEdit).toMatchObject({ preset: 'noir', retouch: own });
    expect(desk.state().photoEdit.transform.rotation).toBe(0);
    desk.revert();
    expect(desk.isChanged()).toBe(false);
  });
});

it('releases the full image and invalidates a pending read on return to the grid', async () => {
  const picture = deskWith(slope);
  picture.release();
  expect(picture.state()).toMatchObject({ activeId: null, bitmap: null, histogram: null });
  const desk = new PhotoDesk(async () => new Uint8Array(512));
  const loaded = desk.lay({ id: 'film', name: 'film.mp4', kind: 'video' }, null);
  expect(desk.state().loading).toBe(true);
  desk.release();
  await loaded;
  expect(desk.state()).toMatchObject({
    activeId: null,
    loading: false,
    videoBytes: null,
    playing: false,
    error: null,
  });
});
