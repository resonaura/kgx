/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { fileOf, framesOf } from '../../src/programs/media/formats/index.js';
import { base64ToBytes, mediaKindOf } from '../../src/programs/media/types.js';
import { decodePng } from '../../src/programs/media/unpng.js';
import { outputOf } from '../../src/programs/viewer/output.js';
import { ViewerSession } from '../../src/programs/viewer/session.js';
import { PICTURES } from '../fixtures/pictures.js';

/** The picture that all the files hold, one of its pixels at a time. */
function pixel(x: number, y: number): readonly number[] {
  const seen = (x - 8) ** 2 + (y - 8) ** 2 < 60;
  return [x * 17, y * 17, y < 8 ? Math.floor(x / 4) * 60 : 40, seen ? 255 : 0];
}

/** How far the worst pixel is off. Where nothing covers, its colour does not count. */
async function worst(name: keyof typeof PICTURES, index = 0): Promise<number> {
  const frames = await framesOf(base64ToBytes(PICTURES[name]), `picture.${name}`);
  const frame = frames?.[index];
  expect([frame?.width, frame?.height]).toEqual([16, 16]);
  if (!frame) return 255;
  const pixels = frame.pixels ?? (await decodePng(frame.file))?.pixels;
  let most = 0;
  for (let at = 0; at < 256; at += 1) {
    const wanted = pixel(at % 16, Math.floor(at / 16));
    const opaque = name === 'ppm';
    for (let ch = 0; ch < 4; ch += 1) {
      if (ch < 3 && wanted[3] === 0 && !opaque) continue;
      const right = ch === 3 && opaque ? 255 : (wanted[ch] ?? 0);
      most = Math.max(most, Math.abs((pixels?.[at * 4 + ch] ?? -999) - right));
    }
  }
  return most;
}

describe('pictures that browsers do not read', () => {
  it.each([
    'ico',
    'icoPng',
    'icns',
    'icnsArgb',
    'tga',
    'tiffLzw',
    'tiffBits',
    'tiffZip',
    'ppm',
    'qoi',
  ] as const)('reads %s to the last pixel', async (name) => {
    expect(await worst(name)).toBe(0);
  });

  it('reads the whole picture of a document with layers', async () => {
    expect(await worst('psd')).toBeLessThanOrEqual(2);
  });

  it('knows all sizes of an icon and all pages of a scan', async () => {
    expect(await framesOf(base64ToBytes(PICTURES.icns), 'a.icns')).toHaveLength(2);
    const pages = await framesOf(base64ToBytes(PICTURES.tiffPages), 'a.tiff');
    expect(pages?.map(({ width }) => width)).toEqual([16, 4]);
  });

  it('gives other programs a file that they can read', async () => {
    const [frame] = (await framesOf(base64ToBytes(PICTURES.qoi), 'a.qoi')) ?? [];
    const file = frame && fileOf(frame);
    expect(file?.mime).toBe('image/png');
    expect((await decodePng(file?.bytes ?? new Uint8Array()))?.width).toBe(16);
  });

  it('leaves files of browsers alone, and says that a broken one cannot be read', async () => {
    expect(await framesOf(Uint8Array.of(0xff, 0xd8, 0xff, 0xe0), 'a.jpg')).toBeNull();
    const broken = base64ToBytes(PICTURES.psd).slice(0, 24);
    broken.fill(255, 14, 22);
    await expect(framesOf(broken, 'a.psd')).rejects.toThrow();
  });

  it('opens them all as pictures', () => {
    for (const name of ['A.icns', 'b.ico', 'c.TIFF', 'd.psd', 'e.tga', 'f.qoi', 'g.ppm'])
      expect(mediaKindOf(name)).toBe('image');
  });

  it('shows any of them in the program, and saves the one that is shown', async () => {
    const file = base64ToBytes(PICTURES.tiffPages);
    const session = new ViewerSession({ read: async () => file, list: async () => [] });
    await session.openById('a.tiff');
    expect(session.state().bitmap).toMatchObject({ part: 0, width: 16, among: [{}, { width: 4 }] });
    await session.showPicture(1);
    expect(session.state().bitmap).toMatchObject({ part: 1, width: 4 });
    const out = await outputOf(session.state(), file);
    expect(out && (await decodePng(out.bytes))?.width).toBe(4);
    // Changes are not lost with another picture: it is asked about them first.
    session.rotate(90);
    await session.showPicture(0);
    expect(session.state()).toMatchObject({ leaving: true, bitmap: { part: 1 } });
    await session.leave('drop');
    expect(session.state()).toMatchObject({ leaving: false, bitmap: { part: 0 }, dirty: false });
  });
});
