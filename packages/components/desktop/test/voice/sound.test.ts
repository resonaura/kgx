/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { resampler } from '../../src/mocks/voice/listen.js';
import { wordTimes } from '../../src/mocks/voice/speech.js';
import { enhanced } from '../../src/programs/voice/sound/enhance.js';
import { flow } from '../../src/programs/voice/sound/flow.js';
import { writeM4a } from '../../src/programs/voice/sound/m4a.js';
import { encodeMp3 } from '../../src/programs/voice/sound/mp3.js';
import { pausesOf, talkOf } from '../../src/programs/voice/sound/quiet.js';
import { Tape, trimmed, without } from '../../src/programs/voice/sound/tape.js';
import { atRate, decodeWav, encodeWav, type Sound } from '../../src/programs/voice/sound/wav.js';

const RATE = 32_000;
/** A tone that is there only where `on` says so. */
const tone = (seconds: number, on: (at: number) => boolean = () => true, pitch = 220): Sound => ({
  rate: RATE,
  samples: Int16Array.from({ length: seconds * RATE }, (_, index) =>
    on(index / RATE) ? Math.sin((2 * Math.PI * pitch * index) / RATE) * 9000 : 0,
  ),
});
/** How often the wave goes up through the middle in a second. */
function pitchOf(samples: Float32Array | Int16Array, rate: number): number {
  let times = 0;
  for (let at = 1; at < samples.length; at += 1)
    if (samples[at - 1]! < 0 && samples[at]! >= 0) times += 1;
  return (times * rate) / samples.length;
}
const joined = (pieces: Iterable<{ readonly samples: Float32Array }>): Float32Array =>
  Float32Array.from([...pieces].flatMap(({ samples }) => [...samples]));

describe('the sound of a recording', () => {
  it('comes back from a WAV as it was, and from what is no WAV as nothing', () => {
    const sound = tone(0.5);
    expect(decodeWav(encodeWav(sound))).toEqual(sound);
    expect(decodeWav(new Uint8Array(60))).toBeNull();
    expect(decodeWav(encodeWav(sound).subarray(0, 20))).toBeNull();
  });

  it('keeps its length and pitch at another rate', () => {
    const { rate, samples } = atRate(tone(1), 48_000);
    expect(rate).toBe(48_000);
    expect(Math.abs(samples.length - 48_000)).toBeLessThan(3);
    expect(pitchOf(samples, rate)).toBeCloseTo(220, -1);
  });

  it('is written over from a place on a tape, and goes on past its end', () => {
    const tape = new Tape(RATE);
    tape.write(0, tone(1).samples);
    tape.write(RATE / 2, new Int16Array(RATE));
    expect(tape.seconds).toBe(1.5);
    expect(tape.bar(10)).toBeGreaterThan(0.5);
    expect(tape.bar(60)).toBe(0);
    expect(tape.sound().samples.subarray(0, 100)).toEqual(tone(1).samples.subarray(0, 100));
  });

  it('is cut to a part, or loses it', () => {
    const sound = tone(3);
    expect(trimmed(sound, 1, 2).samples).toHaveLength(RATE);
    expect(Math.abs(without(sound, 1, 2).samples.length - 2 * RATE)).toBeLessThan(RATE / 20);
  });

  it('has pauses where nothing is said', () => {
    const sound = tone(5, (at) => at < 1 || at > 3);
    const pauses = pausesOf(sound);
    expect(pauses).toHaveLength(1);
    expect(pauses[0]!.from / RATE).toBeCloseTo(1, 0);
    expect(pauses[0]!.to / RATE).toBeCloseTo(3, 0);
    const heard = talkOf(sound, pauses).reduce((all, { from, to }) => all + to - from, 0) / RATE;
    expect(heard).toBeGreaterThan(3);
    expect(heard).toBeLessThan(4);
  });

  it.each([0.5, 1, 1.5, 2])('is played %s times as fast at the same pitch', (speed) => {
    const sound = tone(3);
    const heard = joined(flow(sound, 0, speed));
    expect(heard.length / RATE).toBeCloseTo(3 / speed, 0);
    expect(Math.abs(pitchOf(heard, RATE) - 220)).toBeLessThan(8);
  });

  it('is clearer when it is enhanced: less noise beside the same voice', async () => {
    let seed = 7;
    const noise = (): number => {
      seed = (seed * 16_807) % 2_147_483_647;
      return (seed / 2_147_483_647 - 0.5) * 900;
    };
    const samples = tone(4, (at) => at % 1 > 0.5, 440).samples.map((value) => value + noise());
    const clean = await enhanced({ rate: RATE, samples });
    const power = (sound: Int16Array, from: number): number => {
      const part = sound.subarray(from * RATE, (from + 0.3) * RATE);
      return Math.sqrt(part.reduce((all, value) => all + value * value, 0) / part.length);
    };
    const ratio = (sound: Int16Array): number => power(sound, 2.6) / power(sound, 2.1);
    expect(clean.samples).toHaveLength(samples.length);
    expect(ratio(clean.samples)).toBeGreaterThan(ratio(samples) * 2);
  });
});

describe('the files that are made of it', () => {
  it('are MP3 of whole frames, one after another', async () => {
    const file = await encodeMp3(tone(1).samples, RATE);
    const size = (144_000 * 128) / RATE;
    let frames = 0;
    for (let at = 0; at < file.length; at += size) {
      expect([file[at], file[at + 1]! & 0xfe]).toEqual([0xff, 0xfa]);
      frames += 1;
    }
    expect((frames * 1152) / RATE).toBeGreaterThan(1);
    await expect(encodeMp3(new Int16Array(9), 12_345)).rejects.toThrow('12345 Hz');
  });

  it('are M4A whose table finds every block', () => {
    const blocks = [Uint8Array.of(1, 2, 3), Uint8Array.of(4, 5)];
    const file = writeM4a(
      { rate: 48_000, config: Uint8Array.of(0x11, 0x88), blocks, delay: 0, length: 2048 },
      'Проба',
    );
    const view = new DataView(file.buffer, file.byteOffset, file.length);
    const find = (kind: string): number => {
      const wanted = [...kind].map((sign) => sign.charCodeAt(0));
      return file.findIndex((_, at) => wanted.every((code, index) => file[at + index] === code));
    };
    expect(find('ftyp')).toBe(4);
    const place = view.getUint32(find('stco') + 12);
    expect([...file.subarray(place, place + 5)]).toEqual([1, 2, 3, 4, 5]);
    expect(new TextDecoder().decode(file)).toContain('Проба');
  });
});

describe('what the page hears', () => {
  it('has no seam between blocks when its rate is changed', () => {
    const { samples } = tone(1);
    const heard = resampler(48_000, RATE);
    const source = Float32Array.from({ length: 48_000 }, (_, at) =>
      Math.sin((2 * Math.PI * 220 * at) / 48_000),
    );
    const out: number[] = [];
    for (let at = 0; at < source.length; at += 2048)
      out.push(...heard(source.subarray(at, at + 2048)));
    expect(Math.abs(out.length - RATE)).toBeLessThan(3);
    const worst = out.reduce(
      (most, value, at) => Math.max(most, Math.abs(value / 32_767 - (samples[at] ?? value) / 9000)),
      0,
    );
    expect(worst).toBeLessThan(0.05);
  });

  it('gives words the time when they were first told, in order', () => {
    const times = wordTimes();
    times(['hello'], 1);
    const words = times(['hello', 'my', 'friend'], 2);
    expect(words.map(({ text }) => text)).toEqual(['hello', 'my', 'friend']);
    expect(words[0]!.to).toBeLessThan(1);
    expect(words[2]!.to).toBeCloseTo(1.75);
    for (const [at, word] of words.entries()) {
      expect(word.from).toBeLessThanOrEqual(word.to);
      if (at > 0) expect(word.from).toBeGreaterThanOrEqual(words[at - 1]!.to);
    }
  });
});
