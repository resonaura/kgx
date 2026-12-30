/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { ScreenPicture } from '@kgx/desktop';

/** No camera sends a picture larger than this. */
const MOST = 200 * 1024 * 1024;
/** The head of a `PAM` picture ends with this line. */
const END = 'ENDHDR\n';
const HEAD_MOST = 256;

interface Head {
  readonly start: number;
  readonly width: number;
  readonly height: number;
}

function headOf(data: Buffer): Head | null {
  const text = data.toString('latin1', 0, HEAD_MOST);
  const end = text.indexOf(END);
  if (end < 0) return null;
  const number = (name: string): number =>
    Number(new RegExp(`^${name} (\\d+)$`, 'm').exec(text.slice(0, end))?.[1] ?? 0);
  if (!text.startsWith('P7\n') || number('DEPTH') !== 4 || number('MAXVAL') !== 255) return null;
  return { start: end + END.length, width: number('WIDTH'), height: number('HEIGHT') };
}

/**
 * Cuts a stream of pictures with four bytes for each pixel, one after another, into the pictures.
 * Without a `size` each has a `PAM` head that tells it. The pixels are not copied again.
 */
export class Frames {
  private parts: Buffer[] = [];
  private length = 0;
  /** How long the picture that comes in will be, with its head. */
  private wanted: number;

  constructor(
    private readonly found: (frame: ScreenPicture) => void,
    private readonly size?: { readonly width: number; readonly height: number },
  ) {
    this.wanted = size ? size.width * size.height * 4 : 0;
  }

  push(part: Buffer): void {
    this.parts.push(part);
    this.length += part.length;
    if (this.length < this.wanted) return;
    let all = this.parts.length === 1 ? part : Buffer.concat(this.parts);
    for (;;) {
      const head: Head | null = this.size ? { start: 0, ...this.size } : headOf(all);
      if (!head) {
        if (all.length >= HEAD_MOST) throw new Error('The camera sends no pictures.');
        this.wanted = 0;
        break;
      }
      const { start, width, height } = head;
      const bytes = width * height * 4;
      this.wanted = start + bytes;
      if (bytes === 0 || this.wanted > MOST) throw new Error('The camera sends no pictures.');
      if (all.length < this.wanted) break;
      const pixels = new Uint8ClampedArray(all.buffer, all.byteOffset + start, bytes);
      this.found({ width, height, pixels });
      all = all.subarray(this.wanted);
    }
    this.parts = all.length > 0 ? [all] : [];
    this.length = all.length;
  }
}
