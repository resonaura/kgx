/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createValue } from '../../value.js';
import type { SpeechPort, SpeechState, Utterance } from '../port.js';
import { RATE, styleOf, VoiceModel, type Style, type VoiceRuntime } from './model.js';
import { INDEX, styleFile } from './pack.js';
import type { Play, Playing } from './play.js';
import { breathsOf } from './text.js';
import { NEURAL_VOICES, speakerOf, type StyleName } from './voices.js';

export interface NeuralOptions {
  /** Reads the runtime, which is large, only when the voice is asked to speak. */
  readonly runtime: () => Promise<VoiceRuntime>;
  readonly read: (path: string) => Promise<Uint8Array>;
  readonly play: Play;
  /** The model gives its memory back when nobody has let it speak for so long. */
  readonly restMs?: number;
}

/** The first breath is wanted soon, the others are made while it is heard. */
const STEPS = { first: 5, later: 8 } as const;
/** Short words come again and again: names of buttons, letters, numbers. */
const SHORT = 48;
const KEPT = 80;
/** Pieces are not made further ahead than this, in seconds. */
const AHEAD = 20;
const LIMIT = 0.97;

const calm = (samples: Float32Array): Float32Array => {
  let peak = 0;
  for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
  return peak <= LIMIT ? samples : samples.map((sample) => (sample * LIMIT) / peak);
};
const wait = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

interface Open {
  readonly model: VoiceModel;
  readonly runtime: VoiceRuntime;
  readonly styles: Map<StyleName, Promise<Style>>;
}

/** The voice of the system: made on this computer, and nothing of what it says leaves it. */
export class NeuralSpeech implements SpeechPort {
  private readonly value = createValue<SpeechState>({ voices: NEURAL_VOICES, speaking: false });
  readonly state = this.value.state;
  readonly subscribe = this.value.subscribe;
  private readonly kept = new Map<string, Float32Array>();
  private opened: Promise<Open> | undefined;
  private playing: Playing | undefined;
  private turn = 0;
  /** The model does one thing at a time. */
  private work: Promise<unknown> = Promise.resolve();
  private rest: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly options: NeuralOptions) {}

  private readonly json = async (path: string): Promise<unknown> =>
    JSON.parse(new TextDecoder().decode(await this.options.read(path)));

  private open(): Promise<Open> {
    const opening = async (): Promise<Open> => {
      const [runtime, index] = await Promise.all([this.options.runtime(), this.json(INDEX)]);
      return { runtime, model: await VoiceModel.open(runtime, index), styles: new Map() };
    };
    if (!this.opened) {
      const now = opening();
      this.opened = now;
      now.catch(() => (this.opened = undefined));
    }
    return this.opened;
  }
  private style({ styles, runtime }: Open, name: StyleName): Promise<Style> {
    const known = styles.get(name);
    if (known) return known;
    const made = this.json(styleFile(name)).then((file) => styleOf(runtime, file));
    styles.set(name, made);
    made.catch(() => styles.delete(name));
    return made;
  }

  readonly speak = async (what: Utterance): Promise<boolean> => {
    this.stop();
    const { turn } = this;
    const who = speakerOf(what.voice, what.language);
    if (!who) throw new Error('The voice does not know this language.');
    const breaths = breathsOf(what.text, who.tongue);
    if (breaths.length === 0) return true;
    this.value.set((state) => ({ ...state, speaking: true }));
    clearTimeout(this.rest);
    const over = (): boolean => turn !== this.turn;
    try {
      const { rate = 1, pitch = 1, volume = 1 } = what;
      const high = Math.min(2, Math.max(0.5, pitch));
      const playing = this.options.play(RATE, { volume, pitch: high });
      this.playing = playing;
      for (const [at, text] of breaths.entries()) {
        // What plays higher plays faster too, so that it is made slower by as much.
        const pace = Math.min(4, Math.max(0.3, rate)) / high;
        const steps = at === 0 ? STEPS.first : STEPS.later;
        const samples = await this.make({ text, ...who, rate: pace, steps }, over);
        if (!samples || over()) return false;
        playing.add(samples);
        while (playing.ahead() > AHEAD && !over()) await wait(200);
        if (over()) return false;
      }
      return await playing.end();
    } finally {
      if (!over()) this.quiet();
    }
  };

  private quiet(): void {
    this.playing = undefined;
    this.value.set((state) => (state.speaking ? { ...state, speaking: false } : state));
    clearTimeout(this.rest);
    this.rest = setTimeout(() => void this.close(), this.options.restMs ?? 180_000);
  }

  private make(
    what: Omit<Parameters<VoiceModel['speak']>[0], 'style'> & { readonly style: StyleName },
    over: () => boolean,
  ): Promise<Float32Array | undefined> {
    const key = JSON.stringify([what.text, what.tongue, what.style, what.rate]);
    const known = this.kept.get(key);
    if (known) {
      // The ones that are used stay longest.
      this.kept.delete(key);
      this.kept.set(key, known);
      return Promise.resolve(known);
    }
    const next = this.work.then(async () => {
      if (over()) return undefined;
      const open = await this.open();
      const style = await this.style(open, what.style);
      const samples = await open.model.speak({ ...what, style }, over);
      if (!samples) return undefined;
      const made = calm(samples);
      if (what.text.length <= SHORT) {
        this.kept.set(key, made);
        const [oldest] = this.kept.keys();
        if (this.kept.size > KEPT && oldest !== undefined) this.kept.delete(oldest);
      }
      return made;
    });
    this.work = next.catch(() => undefined);
    return next;
  }

  readonly stop = (): void => {
    this.turn += 1;
    const { playing } = this;
    if (!this.value.state().speaking) return;
    playing?.stop();
    this.quiet();
  };

  /** Gives the memory back. It opens again by itself. */
  async close(): Promise<void> {
    clearTimeout(this.rest);
    this.stop();
    clearTimeout(this.rest);
    const { opened } = this;
    this.opened = undefined;
    this.kept.clear();
    await this.work;
    await (await opened?.catch(() => undefined))?.model.close();
  }
}
