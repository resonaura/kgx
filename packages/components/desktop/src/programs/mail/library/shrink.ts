/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { dataBytes } from '../../notes/host.js';
import type { PickedFile } from '../host.js';

/** The same picture with sides no longer than this, drawn by the browser or by the host. */
export async function shrinkPicture(file: PickedFile, side: number): Promise<PickedFile> {
  const { bytes, name, type } = file;
  const picture = await createImageBitmap(new Blob([bytes.slice()], { type }));
  const scale = side / Math.max(picture.width, picture.height);
  if (scale >= 1) return file;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(picture.width * scale));
  canvas.height = Math.max(1, Math.round(picture.height * scale));
  const context = canvas.getContext('2d');
  if (!context) return file;
  context.imageSmoothingQuality = 'high';
  context.drawImage(picture, 0, 0, canvas.width, canvas.height);
  // A photograph has no clear parts; everything else keeps them.
  const made = type === 'image/jpeg' ? type : 'image/png';
  return { name, type: made, bytes: dataBytes(canvas.toDataURL(made, 0.86)) };
}
