/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { encodePng } from '../../src/programs/media/png.js';
import type { MediaBridge, MediaEntry } from '../../src/programs/media/types.js';
import { decodePng } from '../../src/programs/media/unpng.js';
import { grabCrop, pullCrop } from '../../src/programs/viewer/crop.js';
import { withExif } from '../../src/programs/media/exif.js';
import { croppedFrom, mapMarkup, turned } from '../../src/programs/viewer/markup/map.js';
import { ViewerSession } from '../../src/programs/viewer/session.js';
import type { MarkupItem } from '../../src/programs/viewer/types.js';

const picture = (): Uint8Array => {
  const pixels = new Uint8Array(8 * 4 * 4).map((_, index) => (index * 7) % 256);
  return encodePng(pixels, 8, 4);
};

function disk(names: readonly string[]) {
  const files = new Map(names.map((name) => [`Pictures/${name}`, picture()]));
  const bridge: MediaBridge = {
    read: async (id) => {
      const found = files.get(id);
      if (!found) throw new Error(`There is no ${id}.`);
      return found;
    },
    write: async (id, bytes) => void files.set(id, bytes),
    list: async () =>
      [...files.keys()].map((id): MediaEntry => ({
        id,
        name: id.slice(id.indexOf('/') + 1),
        kind: 'image',
      })),
  };
  return { files, bridge };
}

describe('saving a photo', () => {
  it('writes a format that it cannot write beside the photo, under a free name', async () => {
    const { files, bridge } = disk(['a.gif', 'a.png']);
    const before = files.get('Pictures/a.gif');
    const session = new ViewerSession(bridge);
    await session.openById('Pictures/a.gif');
    session.selectPreset('noir');
    expect(await session.save()).toBe(true);
    expect(files.get('Pictures/a.gif')).toBe(before);
    expect([...files.keys()]).toContain('Pictures/a 2.png');
    expect(session.state()).toMatchObject({ name: 'a 2.png', dirty: false });
  });

  it('says so when the disk refuses, and keeps the changes', async () => {
    const { bridge } = disk(['a.png']);
    const session = new ViewerSession({
      ...bridge,
      write: () => Promise.reject(new Error('The disk is full.')),
    });
    await session.openById('Pictures/a.png');
    session.selectPreset('noir');
    expect(await session.save()).toBe(false);
    expect(session.state()).toMatchObject({
      notice: { text: 'Not saved: {reason}', values: { reason: 'The disk is full.' } },
      dirty: true,
    });
  });

  it('asks before it leaves changes behind', async () => {
    const { files, bridge } = disk(['a.png', 'b.png']);
    const before = files.get('Pictures/a.png');
    const session = new ViewerSession(bridge);
    await session.openById('Pictures/a.png');
    session.selectPreset('noir');
    await session.openById('Pictures/b.png');
    expect(session.state()).toMatchObject({ name: 'a.png', leaving: true });
    await session.leave('stay');
    expect(session.state()).toMatchObject({ name: 'a.png', leaving: false, dirty: true });
    await session.openById('Pictures/b.png');
    await session.leave('save');
    expect(session.state().name).toBe('b.png');
    expect(files.get('Pictures/a.png')).not.toBe(before);
  });

  it('keeps the changes in a copy when the program ends', async () => {
    const { files, bridge } = disk(['a.png']);
    const before = files.get('Pictures/a.png');
    const session = new ViewerSession(bridge);
    await session.openById('Pictures/a.png');
    session.selectPreset('noir');
    await session.keep();
    await session.keep();
    expect(files.get('Pictures/a.png')).toBe(before);
    expect([...files.keys()]).toEqual(['Pictures/a.png', 'Pictures/a (edited).png']);
  });

  it('undoes the pull of a slider in one step', async () => {
    const session = new ViewerSession(disk(['a.png']).bridge);
    await session.openById('Pictures/a.png');
    for (const value of [10, 20, 30]) session.setAdjustment('contrast', value);
    session.setAdjustment('contrast', 30, true);
    session.setAdjustment('tint', 5, true);
    session.undo();
    expect(session.state().photoEdit.adjustments).toMatchObject({ contrast: 30, tint: 0 });
    session.undo();
    expect(session.state()).toMatchObject({ dirty: false, canUndo: false });
  });
});

const line: MarkupItem = {
  id: 'l',
  kind: 'line',
  x1: 0.25,
  y1: 0.5,
  x2: 0.75,
  y2: 0.5,
  color: '#000000',
  strokeWidth: 1,
  opacity: 1,
};

describe('markup and frames', () => {
  it('stays on what it marks when the page is turned or cut', () => {
    expect(mapMarkup([line], turned(90))[0]).toMatchObject({
      x1: 0.5,
      y1: 0.25,
      x2: 0.5,
      y2: 0.75,
    });
    const back = mapMarkup(mapMarkup([line], turned(90)), turned(-90));
    expect(back[0]).toMatchObject({ x1: 0.25, y1: 0.5, x2: 0.75, y2: 0.5 });
    const half = croppedFrom(null, { x: 0.25, y: 0, width: 0.5, height: 1 });
    expect(mapMarkup([line], half)[0]).toMatchObject({ x1: 0, x2: 1 });
  });

  it('pulls a side of the frame, all of it, or a new one', () => {
    const crop = { x: 0.2, y: 0.2, width: 0.6, height: 0.6 };
    const reach = { x: 0.02, y: 0.02 };
    const corner = grabCrop(crop, { x: 0.8, y: 0.8 }, reach);
    const pulled = pullCrop(crop, corner, { x: 0.8, y: 0.8 }, { x: 0.7, y: 2 });
    expect(pulled.width).toBeCloseTo(0.5);
    expect(pulled.height).toBeCloseTo(0.8);
    const inside = grabCrop(crop, { x: 0.5, y: 0.5 }, reach);
    expect(pullCrop(crop, inside, { x: 0.5, y: 0.5 }, { x: 0.9, y: 0.5 }).x).toBeCloseTo(0.4);
    expect(grabCrop(crop, { x: 0.05, y: 0.5 }, reach)).toEqual({ kind: 'new' });
  });
});

describe('files of pictures', () => {
  it('reads back the pixels of a PNG', async () => {
    const pixels = new Uint8Array(5 * 3 * 4).map((_, index) => (index * 31) % 256);
    const read = await decodePng(encodePng(pixels, 5, 3));
    expect(read).toMatchObject({ width: 5, height: 3 });
    expect([...(read?.pixels ?? [])]).toEqual([...pixels]);
    expect(await decodePng(new Uint8Array([1, 2, 3]))).toBeNull();
  });

  it('keeps what the camera wrote, but not how the photo was turned', () => {
    const tiff = [0x49, 0x49, 42, 0, 8, 0, 0, 0, 1, 0, 0x12, 1, 3, 0, 1, 0, 0, 0, 6, 0, 0, 0];
    const body = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
    const camera = new Uint8Array([
      0xff,
      0xd8,
      0xff,
      0xe1,
      0,
      body.length + 2,
      ...body,
      0xff,
      0xda,
    ]);
    const out = withExif(new Uint8Array([0xff, 0xd8, 0xff, 0xdb]), camera);
    expect(Array.from(out.slice(0, 4))).toEqual([0xff, 0xd8, 0xff, 0xe1]);
    expect(out[12 + 18]).toBe(1);
    expect(Array.from(out.slice(-2))).toEqual([0xff, 0xdb]);
  });
});
