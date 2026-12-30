/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { signsOf, type Tongue } from './text.js';

/** As much of ONNX Runtime as the voice needs. That for pages and that for Node both have it. */
export interface RuntimeTensor {
  readonly data: unknown;
  readonly dims: readonly number[];
}
export interface RuntimeSession {
  run(feeds: Record<string, RuntimeTensor>): Promise<Readonly<Record<string, RuntimeTensor>>>;
  release(): Promise<void>;
}
export interface VoiceRuntime {
  readonly floats: (data: Float32Array, dims: readonly number[]) => RuntimeTensor;
  readonly whole: (data: BigInt64Array, dims: readonly number[]) => RuntimeTensor;
  readonly open: (model: string) => Promise<RuntimeSession>;
}

export const RATE = 44_100;
/** So many samples come from one step of what the model thinks in. */
const HOP = 512 * 6;
const DEPTH = 24 * 6;
/** At this the voice speaks as people do. */
const PACE = 1.05;

export const PARTS = ['duration_predictor', 'text_encoder', 'vector_estimator', 'vocoder'] as const;
type Part = (typeof PARTS)[number];

export interface Style {
  readonly rhythm: RuntimeTensor;
  readonly timbre: RuntimeTensor;
}
const isList = (value: unknown): value is readonly unknown[] => Array.isArray(value);
const flat = (value: unknown): readonly number[] =>
  isList(value) ? value.flatMap(flat) : typeof value === 'number' ? [value] : [];

/** How somebody speaks, out of the file for it. */
export function styleOf(runtime: VoiceRuntime, file: unknown): Style {
  const part = (name: string): RuntimeTensor => {
    const at: unknown = typeof file === 'object' && file !== null ? Reflect.get(file, name) : null;
    if (typeof at !== 'object' || at === null) throw new Error(`The voice has no ${name}.`);
    const dims = flat(Reflect.get(at, 'dims'));
    const data = Float32Array.from(flat(Reflect.get(at, 'data')));
    if (dims.length !== 3 || dims.reduce((all, one) => all * one, 1) !== data.length)
      throw new Error(`The ${name} of the voice is broken.`);
    return runtime.floats(data, dims);
  };
  return { rhythm: part('style_dp'), timbre: part('style_ttl') };
}

const numbers = (tensor: RuntimeTensor | undefined, name: string): Float32Array => {
  if (!(tensor?.data instanceof Float32Array)) throw new Error(`The model gave no ${name}.`);
  return tensor.data;
};

/** Numbers around zero, as they fall by themselves. */
function noise(length: number, random: () => number): Float32Array {
  const made = new Float32Array(length);
  for (let at = 0; at < length; at += 2) {
    const far = Math.sqrt(-2 * Math.log(Math.max(1e-7, random())));
    const turn = 2 * Math.PI * random();
    made[at] = far * Math.cos(turn);
    if (at + 1 < length) made[at + 1] = far * Math.sin(turn);
  }
  return made;
}

export interface Wanted {
  readonly text: string;
  readonly tongue: Tongue;
  readonly style: Style;
  /** 1 is how the voice speaks by itself. */
  readonly rate: number;
  /** More of them sound cleaner and take longer. */
  readonly steps: number;
}

/** Supertonic 3 by Supertone: a text and a voice become samples. */
export class VoiceModel {
  private constructor(
    private readonly runtime: VoiceRuntime,
    private readonly parts: Readonly<Record<Part, RuntimeSession>>,
    private readonly index: readonly number[],
    private readonly random: () => number,
  ) {}

  static async open(
    runtime: VoiceRuntime,
    index: unknown,
    random: () => number = Math.random,
  ): Promise<VoiceModel> {
    const signs = flat(index);
    if (signs.length === 0) throw new Error('The voice knows no signs.');
    const [duration_predictor, text_encoder, vector_estimator, vocoder] = await Promise.all([
      runtime.open('duration_predictor'),
      runtime.open('text_encoder'),
      runtime.open('vector_estimator'),
      runtime.open('vocoder'),
    ]);
    const parts = { duration_predictor, text_encoder, vector_estimator, vocoder };
    return new VoiceModel(runtime, parts, signs, random);
  }

  /** Undefined when `stopped` said so before the end. */
  async speak(
    { text, tongue, style, rate, steps }: Wanted,
    stopped: () => boolean = () => false,
  ): Promise<Float32Array | undefined> {
    const { runtime, parts } = this;
    const signs = signsOf(text, tongue, this.index);
    const text_ids = runtime.whole(BigInt64Array.from(signs, BigInt), [1, signs.length]);
    const text_mask = runtime.floats(new Float32Array(signs.length).fill(1), [1, 1, signs.length]);
    const [told, encoded] = await Promise.all([
      parts.duration_predictor.run({ text_ids, style_dp: style.rhythm, text_mask }),
      parts.text_encoder.run({ text_ids, style_ttl: style.timbre, text_mask }),
    ]);
    const [seconds = 0] = numbers(told.duration, 'duration');
    const samples = Math.floor((seconds / (rate * PACE)) * RATE);
    const { text_emb } = encoded;
    if (!text_emb || !(samples > 0)) throw new Error('The voice has nothing to say.');
    const length = Math.ceil(samples / HOP);
    const latent_mask = runtime.floats(new Float32Array(length).fill(1), [1, 1, length]);
    let latent = runtime.floats(noise(DEPTH * length, this.random), [1, DEPTH, length]);
    const total_step = runtime.floats(Float32Array.of(steps), [1]);
    for (let step = 0; step < steps; step += 1) {
      if (stopped()) return undefined;
      const { denoised_latent } = await parts.vector_estimator.run({
        noisy_latent: latent,
        text_emb,
        style_ttl: style.timbre,
        latent_mask,
        text_mask,
        current_step: runtime.floats(Float32Array.of(step), [1]),
        total_step,
      });
      latent = runtime.floats(numbers(denoised_latent, 'sound'), [1, DEPTH, length]);
    }
    if (stopped()) return undefined;
    const { wav_tts } = await parts.vocoder.run({ latent });
    return numbers(wav_tts, 'samples').slice(0, samples);
  }

  async close(): Promise<void> {
    for (const part of PARTS) await this.parts[part].release();
  }
}
