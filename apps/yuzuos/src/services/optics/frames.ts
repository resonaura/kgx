/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { readPpm, type Ppm } from '../screen/ppm.js';

/** No camera sends a picture larger than this. */
const MOST = 200 * 1024 * 1024;
const HEAD = /^P6\s+(\d+)\s+(\d+)\s+255\s/;

/** Cuts a stream of `P6` pictures, one after another, into the pictures. */
export class Frames {
  private parts: Buffer[] = [];
  private length = 0;
  /** How long the picture that comes in will be. */
  private wanted = 0;

  constructor(private readonly found: (frame: Ppm) => void) {}

  push(part: Buffer): void {
    this.parts.push(part);
    this.length += part.length;
    if (this.length < this.wanted) return;
    let all = Buffer.concat(this.parts);
    for (;;) {
      const head = HEAD.exec(all.toString('latin1', 0, 64));
      if (!head) {
        if (all.length >= 64) throw new Error('The camera sends no pictures.');
        this.wanted = 0;
        break;
      }
      const [start, width, height] = head;
      this.wanted = start.length + Number(width) * Number(height) * 3;
      if (this.wanted > MOST) throw new Error('The camera sends no pictures.');
      if (all.length < this.wanted) break;
      this.found(readPpm(all.subarray(0, this.wanted)));
      all = all.subarray(this.wanted);
    }
    this.parts = [all];
    this.length = all.length;
  }
}
