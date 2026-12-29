/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { outputFor } from '../../audio/engine.js';
import type { Speaker } from '../../programs/voice/index.js';
import type { Piece } from '../../programs/voice/sound/flow.js';

/** So much is made ahead: a page that is behind others is called only once a second. */
const AHEAD = 1.5;
const BLOCK = 0.12;

interface Mark {
  readonly begins: number;
  readonly long: number;
  readonly from: number;
  readonly to: number;
}

/** Plays the pieces one after another, and knows which of them is heard. */
export function playOnPage(rate: number, pieces: Iterator<Piece>, ended: () => void): Speaker {
  const context = new AudioContext();
  const out = outputFor(context, 'voice');
  let marks: Mark[] = [];
  let next = context.currentTime + 0.05;
  let all = false;
  let stopped = false;
  let last = 0;

  const more = (): void => {
    while (!all && next < context.currentTime + AHEAD) {
      const parts: Piece[] = [];
      let length = 0;
      while (length < BLOCK * rate) {
        const { value, done } = pieces.next();
        if (done === true) {
          all = true;
          break;
        }
        parts.push(value);
        length += value.samples.length;
      }
      if (length === 0) break;
      const buffer = context.createBuffer(1, length, rate);
      const samples = buffer.getChannelData(0);
      let at = 0;
      next = Math.max(next, context.currentTime);
      for (const { samples: part, from, to } of parts) {
        samples.set(part, at);
        marks.push({ begins: next + at / rate, long: part.length / rate, from, to });
        at += part.length;
      }
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(out);
      source.start(next);
      next += length / rate;
    }
  };
  const at = (): number => {
    const now = context.currentTime - (context.outputLatency || context.baseLatency || 0);
    const index = marks.findLastIndex(({ begins }) => begins <= now);
    const mark = marks[Math.max(0, index)];
    if (!mark) return last;
    if (index > 64) marks = marks.slice(index);
    const share = Math.max(0, Math.min(1, (now - mark.begins) / mark.long));
    last = mark.from + (mark.to - mark.from) * share;
    return last;
  };
  const stop = (): void => {
    if (stopped) return;
    last = at();
    marks = [];
    stopped = true;
    clearInterval(timer);
    void context.close();
  };
  const timer = setInterval(() => {
    more();
    if (!all || context.currentTime < next) return;
    stop();
    ended();
  }, 60);
  more();
  void context.resume();
  return { at, stop };
}
