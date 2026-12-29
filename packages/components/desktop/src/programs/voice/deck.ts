/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createValue } from '../../core/value.js';
import type { Said } from '../../locale/phrase.js';
import { enhanced } from './sound/enhance.js';
import { flow } from './sound/flow.js';
import { pausesOf, talkOf, type Span } from './sound/quiet.js';
import type { Tape } from './sound/tape.js';
import type { Sound } from './sound/wav.js';
import type { Speaker, VoiceHost } from './host.js';
import type { Listening } from './library/types.js';

/** What a tape is heard as, made once and kept for as long as the tape stays the same. */
interface Heard {
  readonly tape: Tape;
  readonly length: number;
  readonly clean: Sound;
}

/** Lets one hear a tape from any place, at any speed. */
export class Deck {
  private speaker: Speaker | null = null;
  private heard: Heard | null = null;
  private turn = 0;
  /** Where the red line stands while nothing is heard, in seconds. */
  readonly rests = createValue(0);
  private rate = 1;

  constructor(
    private readonly host: Pick<VoiceHost, 'play' | 'rest'>,
    /** Told when it begins, ends by itself, or has something to say. */
    private readonly tell: (state: { playing?: boolean; busy?: Said | null }) => void,
  ) {}

  at(): number {
    return this.speaker ? this.speaker.at() / this.rate : this.rests.state();
  }
  get playing(): boolean {
    return this.speaker !== null;
  }

  put(seconds: number): void {
    this.stop();
    this.rests.set(() => Math.max(0, seconds));
  }

  stop(): void {
    this.turn += 1;
    const { speaker } = this;
    if (!speaker) return;
    const at = this.at();
    this.speaker = null;
    this.rests.set(() => at);
    void speaker.stop();
    this.tell({ playing: false });
  }

  /** Clear sound takes a moment to make, and is kept until the tape is another. */
  async clean(tape: Tape): Promise<Sound> {
    const { heard } = this;
    if (heard?.tape === tape && heard.length === tape.length) return heard.clean;
    this.tell({ busy: 'Enhancing Recording…' });
    try {
      const { length } = tape;
      const clean = await enhanced(tape.sound(), this.host.rest);
      this.heard = { tape, length, clean };
      return clean;
    } finally {
      this.tell({ busy: null });
    }
  }

  async play(
    tape: Tape,
    { speed, skip, enhance }: Listening,
    within?: { readonly from: number; readonly to: number },
  ): Promise<void> {
    this.stop();
    const { turn } = this;
    const sound = enhance ? await this.clean(tape) : tape.sound();
    // Something else was asked for meanwhile.
    if (turn !== this.turn) return;
    const { rate, samples } = sound;
    const first = within ? within.from * rate : 0;
    const last = within ? within.to * rate : samples.length;
    let from = Math.round(this.rests.state() * rate);
    if (from < first || from >= last - rate * 0.05) from = Math.round(first);
    const talk: readonly Span[] = skip
      ? talkOf(sound, pausesOf(sound))
      : [{ from: 0, to: samples.length }];
    const spans = talk
      .map((span) => ({ from: Math.max(from, span.from), to: Math.min(last, span.to) }))
      .filter((span) => span.to > span.from);
    this.rate = rate;
    this.rests.set(() => from / rate);
    this.speaker = this.host.play(rate, flow(sound, from, speed, spans), () => {
      if (turn !== this.turn) return;
      this.stop();
      this.rests.set(() => last / rate);
    });
    this.tell({ playing: true });
  }
}
