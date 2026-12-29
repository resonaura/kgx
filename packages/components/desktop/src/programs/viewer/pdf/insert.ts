/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mediaKindOf } from '../../media/types.js';
import { decodeImageBytes } from '../decode.js';
import { openPdf, PdfLockedError } from './paper.js';
import { parsePdf } from './parser.js';
import { picturePdf } from './picture.js';
import type { PdfPageModel } from './types.js';

/**
 * The pages that a file brings to a document: its own, or one with the picture that it is. A picture
 * is no wider than the page it is put behind.
 */
export async function pagesFrom(
  name: string,
  bytes: Uint8Array,
  beside: Pick<PdfPageModel, 'width'> | undefined,
): Promise<readonly PdfPageModel[]> {
  if (mediaKindOf(name) === 'pdf') {
    const { pages, file } = (await openPdf(bytes)).pdf;
    // What is protected can be drawn at most, and not be copied into another document.
    if ((pages[0]?.source?.file ?? file)?.encrypted) throw new PdfLockedError();
    return pages;
  }
  const { width, height, pixels } = await decodeImageBytes(bytes, name);
  const dpi = Math.max(72, (width * 72) / (beside?.width ?? 612));
  const picture = { width, height, pixels: new Uint8Array(pixels), jpeg: null, dpi };
  return (await parsePdf(picturePdf(picture, name))).pages;
}
