/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { expect, it, vi } from 'vitest';
import { ViewerSession } from '../../src/programs/viewer/session.js';
import { rasterSize } from '../../src/programs/viewer/stage/zoom.js';

it('passes local movies to the decoder by path without buffering the entire file', async () => {
  const read = vi.fn(async () => new Uint8Array());
  const session = new ViewerSession({
    moviePath: (id) => '/media/' + id,
    openMovie: vi.fn(),
    read,
  });
  await session.openEntry({ id: 'film.mp4', name: 'film.mp4', size: 2 ** 30, kind: 'video' });
  expect(session.state()).toMatchObject({
    loading: false,
    playing: true,
    moviePath: '/media/film.mp4',
    kind: 'video',
  });
  expect(read).not.toHaveBeenCalled();
});

it('reuses a bounded photo raster between fit and high zoom on Retina screens', () => {
  const photo = { width: 6048, height: 4032 };
  const fit = rasterSize(photo, 0.15, 2, true);
  expect(fit.width * 2).toBe(2560);
  expect(rasterSize(photo, 4, 2, true)).toEqual(fit);
  expect(rasterSize(photo, 0.15, 2, false)).not.toEqual(rasterSize(photo, 4, 2, false));
});
