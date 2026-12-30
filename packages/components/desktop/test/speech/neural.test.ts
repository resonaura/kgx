/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { expect, it, vi } from 'vitest';
import {
  breathsOf,
  joinSpeech,
  NeuralSpeech,
  speakerOf,
  tongueOf,
  type PackState,
  type Playing,
  type RuntimeTensor,
  type SpeechPort,
  type SpeechState,
  type VoicePack,
  type VoiceRuntime,
} from '../../src/index.js';
import { createValue } from '../../src/core/value.js';

it('knows its languages with and without a country', () => {
  expect(tongueOf('pt-BR')).toBe('pt');
  expect(tongueOf('uk_UA')).toBe('uk');
  expect(tongueOf('zh-Hans')).toBeUndefined();
  expect(speakerOf(undefined, 'ru-RU')).toEqual({ style: 'F1', tongue: 'ru' });
  expect(speakerOf('yuzu:M3:de', 'en')).toEqual({ style: 'M3', tongue: 'de' });
  expect(speakerOf('Alex', 'en')).toBeUndefined();
});

it('begins with one sentence, and puts the next ones together', () => {
  const text = 'Hello there. “This” is new 🎉! And so is this – really.';
  expect(breathsOf(text, 'en')).toEqual([
    'Hello there.',
    '"This" is new! And so is this - really.',
  ]);
  expect(breathsOf('Close', 'en')).toEqual(['Close.']);
  expect(breathsOf(' … 🎉 ', 'en')).toEqual([]);
  const long = breathsOf(`${'word '.repeat(200)}end`, 'en');
  expect(long.every((breath) => breath.length <= 262)).toBe(true);
  expect(long.join(' ').match(/word/g)).toHaveLength(200);
});

/** A model that gives one step of silence for each sign, and counts what it is asked. */
function runtime() {
  const tensor = (data: unknown, dims: readonly number[]): RuntimeTensor => ({ data, dims });
  const asked: string[] = [];
  const made: VoiceRuntime = {
    floats: tensor,
    whole: tensor,
    open: async (part) => ({
      release: vi.fn(async () => undefined),
      run: async (feeds): Promise<Record<string, RuntimeTensor>> => {
        asked.push(part);
        if (part === 'duration_predictor') return { duration: tensor(Float32Array.of(0.5), [1]) };
        if (part === 'text_encoder') return { text_emb: tensor(new Float32Array(1), [1]) };
        if (part === 'vector_estimator')
          return { denoised_latent: tensor(feeds.noisy_latent?.data, [1]) };
        return { wav_tts: tensor(new Float32Array(44_100).fill(2), [1, 44_100]) };
      },
    }),
  };
  return { made, asked };
}
const style = { dims: [1, 1, 2], data: [[[0, 1]]] };
const files = async (path: string): Promise<Uint8Array> =>
  new TextEncoder().encode(
    JSON.stringify(
      path.endsWith('indexer.json')
        ? Array.from({ length: 1200 }, (_, at) => at)
        : { style_dp: style, style_ttl: style },
    ),
  );

it('speaks breath by breath, keeps short words, and stops in between', async () => {
  const { made, asked } = runtime();
  const heard: Float32Array[] = [];
  let end: (whole: boolean) => void = () => undefined;
  const play = (): Playing => ({
    ahead: () => 0,
    add: (samples) => void heard.push(samples),
    end: () => new Promise((done) => (end = done)),
    stop: () => end(false),
  });
  const speech = new NeuralSpeech({ runtime: async () => made, read: files, play });
  const first = speech.speak({ text: 'One. Two.', language: 'en' });
  expect(speech.state().speaking).toBe(true);
  await vi.waitFor(() => expect(heard).toHaveLength(2));
  // As loud as it may be, and as long as the model says.
  expect(Math.max(...(heard[0] ?? []))).toBeCloseTo(0.97);
  expect(heard[0]).toHaveLength(Math.floor((0.5 / 1.05) * 44_100));
  await vi.waitFor(() => (end(true), expect(speech.state().speaking).toBe(false)));
  expect(await first).toBe(true);

  asked.length = 0;
  const again = speech.speak({ text: 'One.', language: 'en' });
  await vi.waitFor(() => expect(heard).toHaveLength(3));
  expect(asked).toEqual([]);
  speech.stop();
  expect(await again).toBe(false);
  expect(speech.state().speaking).toBe(false);
  await speech.close();
});

const port = (voices: SpeechState['voices']): SpeechPort => {
  const value = createValue<SpeechState>({ voices, speaking: false });
  return {
    state: value.state,
    subscribe: value.subscribe,
    speak: vi.fn(async () => true),
    stop: vi.fn(),
  };
};

it('leaves the word to the other voices until its files are here', async () => {
  const state = createValue<PackState>({ kind: 'absent' });
  const pack: VoicePack = {
    state: state.state,
    subscribe: state.subscribe,
    get: vi.fn(),
    cancel: vi.fn(),
    remove: vi.fn(),
  };
  const others = port([{ id: 'Alex', name: 'Alex', language: 'en-US', local: true }]);
  const own = port([]);
  const speech = joinSpeech(others, own, pack);
  expect(speech.state().voices).toHaveLength(1);
  await speech.speak({ text: 'Hi', language: 'en' });
  expect(others.speak).toHaveBeenCalledTimes(1);

  state.set(() => ({ kind: 'here' }));
  expect(speech.state().voices.length).toBeGreaterThan(300);
  await speech.speak({ text: 'Hi', language: 'en' });
  expect(own.speak).toHaveBeenCalledTimes(1);
  await speech.speak({ text: '你好', language: 'zh-CN' });
  await speech.speak({ text: 'Hi', voice: 'Alex', language: 'en' });
  expect(others.speak).toHaveBeenCalledTimes(3);
  await expect(
    joinSpeech(undefined, own, pack).speak({ text: '你好', language: 'zh' }),
  ).rejects.toThrow();
});
