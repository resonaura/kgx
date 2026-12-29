/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Piece } from './flow.js';

interface Mark {
  readonly begins: number;
  readonly long: number;
  readonly from: number;
  readonly to: number;
}

/** Which place of a recording is heard, when its pieces were given away to be played later. */
export class Heard {
  private marks: Mark[] = [];
  private last = 0;

  constructor(private readonly rate: number) {}

  /** The piece will be heard from this time on, in seconds of the one who plays it. */
  put(begins: number, { samples, from, to }: Piece): void {
    this.marks.push({ begins, long: samples.length / this.rate, from, to });
  }

  at(now: number): number {
    const index = this.marks.findLastIndex(({ begins }) => begins <= now);
    const mark = this.marks[Math.max(0, index)];
    if (!mark) return this.last;
    if (index > 64) this.marks = this.marks.slice(index);
    const share = Math.max(0, Math.min(1, (now - mark.begins) / mark.long));
    this.last = mark.from + (mark.to - mark.from) * share;
    return this.last;
  }
}
