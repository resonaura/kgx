/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Word } from './library/types.js';
import type { Going, VoiceHost } from './host.js';
import type { Tape } from './sound/tape.js';

interface TakerTells {
  /** The microphone went away by itself. */
  readonly ended: () => void;
  /** A good moment to save what there is, should the computer go off. */
  readonly keep: () => void;
}

interface Writing {
  readonly language: string;
  /** All that was said since the beginning of this take, and where on the tape it is by now. */
  readonly heard: (words: readonly Word[], to: number) => void;
}

const KEEP_EVERY = 30_000;

/** Puts what the microphone hears on a tape. */
export class Taker {
  private going_: { readonly tape: Tape; place: number; readonly parts: readonly Going[] } | null =
    null;
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor(
    private readonly host: Pick<VoiceHost, 'listen' | 'speech'>,
    private readonly tells: TakerTells,
  ) {}

  get going(): boolean {
    return this.going_ !== null;
  }
  /** Where on the tape it writes, in seconds. */
  at(): number {
    const { going_ } = this;
    return going_ ? going_.place / going_.tape.rate : 0;
  }

  /** False where the person does not let it listen. */
  async start(tape: Tape, seconds: number, writing?: Writing): Promise<boolean> {
    let place = Math.round(seconds * tape.rate);
    let own: Taker['going_'] = null;
    const microphone = await this.host.listen(tape.rate, {
      heard: (samples) => {
        // What comes before the start is done counts too.
        tape.write(place, samples);
        place += samples.length;
        if (own) own.place = place;
      },
      gone: () => {
        if (own && this.going_ === own) this.tells.ended();
      },
    });
    if (!microphone) return false;
    const speech =
      writing &&
      this.host.speech?.live?.(writing.language, (words) =>
        writing.heard(
          words.map(({ text, from, to }) => ({ text, from: from + seconds, to: to + seconds })),
          place / tape.rate,
        ),
      );
    own = { tape, place, parts: speech ? [microphone, speech] : [microphone] };
    this.going_ = own;
    this.timer = setInterval(this.tells.keep, KEEP_EVERY);
    return true;
  }

  async stop(): Promise<void> {
    const { going_ } = this;
    this.going_ = null;
    clearInterval(this.timer);
    if (going_) await Promise.all(going_.parts.map((part) => part.stop()));
  }
}
