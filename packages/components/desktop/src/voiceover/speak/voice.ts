/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { SpeechPort } from '../../core/speech/port.js';
import { voiceFor } from '../../core/speech/port.js';
import { createValue } from '../../core/value.js';
import type { VoiceOverSettings } from '../settings.js';

/** Where a speech begins that nobody hears: as long as it takes to read it. */
const READING = 45;

export interface Line {
  /** What the caption shows. */
  readonly shown: string;
  /** What the voice gets, with signs and own words replaced. */
  readonly spoken: string;
  readonly language: string;
  /** Called when it is its turn. */
  readonly begin?: () => void;
}

/** 50 is the voice by itself; the ends are a third as fast and three times as fast. */
export const rateOf = (percent: number): number =>
  Math.round(3 ** ((percent - 50) / 50) * 100) / 100;
export const pitchOf = (percent: number): number => percent / 50;

/** Says one line after the other, and shows each while it is said. */
export class Voice {
  readonly line = createValue<string>('');
  private readonly waiting: Line[] = [];
  private turn = 0;
  private busy = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly speech: SpeechPort | undefined,
    private readonly settings: () => VoiceOverSettings,
    private readonly report: (error: unknown) => void,
  ) {}

  /** `now` ends what is said, and forgets what waits. */
  say(line: Line, now: boolean): void {
    if (line.shown === '') return;
    if (now) this.stop();
    this.waiting.push(line);
    if (!this.busy) this.next();
  }

  stop(): void {
    this.turn += 1;
    this.waiting.length = 0;
    this.busy = false;
    clearTimeout(this.timer);
    this.speech?.stop();
  }

  get speaking(): boolean {
    return this.busy;
  }

  private next(): void {
    const line = this.waiting.shift();
    this.busy = line !== undefined;
    if (!line) return;
    const { turn } = this;
    line.begin?.();
    this.line.set(() => line.shown);
    const done = (): void => {
      if (turn === this.turn) this.next();
    };
    const silent = (): void => {
      this.timer = setTimeout(done, 400 + line.shown.length * READING);
    };
    const { muted, voice, rate, pitch, volume, intonation } = this.settings();
    if (muted || !this.speech || line.spoken === '') return silent();
    const { voices } = this.speech.state();
    // The voice of the system is not here yet, and there is no other.
    if (this.speech.pack && voices.length === 0) return silent();
    const chosen = voices.find(({ id }) => id === voice);
    const tongue = (tag: string): string | undefined => tag.toLowerCase().split(/[-_]/)[0];
    // The voice of the person reads what it can; other letters need one of their own language.
    const fits = chosen && tongue(chosen.language) === tongue(line.language);
    const mine = fits ? chosen : (voiceFor(voices, line.language) ?? chosen);
    this.speech
      .speak({
        text: line.spoken,
        voice: mine?.id,
        language: line.language,
        rate: rateOf(rate),
        pitch: pitchOf(pitch),
        volume: volume / 100,
        intonation: intonation / 50,
      })
      .then(done, (error: unknown) => {
        if (turn !== this.turn) return;
        this.report(error);
        silent();
      });
  }
}
