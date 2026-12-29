/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { decodeWav, encodeWav, type Piece } from '@kgx/desktop/programs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { decodeHere, m4aHere, soundsIn } from '../../src/services/voice/files.js';
import { commandOf, run, spawn, type Spawn } from '../../src/services/voice/run.js';
import { listenHere, playHere } from '../../src/services/voice/sound.js';
import { wordsOf } from '../../src/services/voice/words.js';

const SELF = { id: 'com.kazumigx.yuzuos.voice', name: 'Voice Memos' };
/** In the place of a program of PipeWire, a script that does what it would. */
const instead = (script: string, calls: (readonly string[])[] = []): Spawn => {
  return (command, args) => {
    calls.push([command, ...args]);
    return spawn(process.execPath, ['-e', script]);
  };
};

let folder: string;
beforeEach(() => void (folder = mkdtempSync(join(tmpdir(), 'yuzu-voice-test-'))));
afterEach(() => rmSync(folder, { recursive: true, force: true }));

describe('the microphone', () => {
  it('hears whole samples, whatever the parts are that they come in', async () => {
    const heard: number[] = [];
    const gone = vi.fn();
    const calls: (readonly string[])[] = [];
    const script = `
      process.stdout.write(Buffer.from([1, 0, 2]));
      setTimeout(() => process.stdout.write(Buffer.from([0, 255, 255])), 60);
      setInterval(() => {}, 1000);`;
    const going = await listenHere(
      32_000,
      { heard: (samples) => heard.push(...samples), gone },
      { ...SELF, start: instead(script, calls) },
    );
    await expect.poll(() => heard).toEqual([1, 2, -1]);
    await going.stop();
    await new Promise((done) => setTimeout(done, 80));
    expect(gone).not.toHaveBeenCalled();
    expect(calls[0]).toEqual(
      expect.arrayContaining(['parec', '--rate=32000', `--property=application.id=${SELF.id}`]),
    );
  });

  it('says when it is taken away, and why it never came', async () => {
    const gone = vi.fn();
    const listener = { heard: () => undefined, gone };
    await listenHere(32_000, listener, {
      ...SELF,
      start: instead(`process.stdout.write(Buffer.alloc(8)); setTimeout(() => {}, 50)`),
    });
    await expect.poll(() => gone.mock.calls.length).toBe(1);
    const refused = instead(`console.error('Connection refused'); process.exit(1)`);
    await expect(listenHere(32_000, listener, { ...SELF, start: refused })).rejects.toThrow(
      'Connection refused',
    );
    expect(gone).toHaveBeenCalledTimes(1);
  });
});

describe('playing', () => {
  function* pieces(count: number): Generator<Piece> {
    for (let at = 0; at < count; at += 1)
      yield { samples: new Float32Array(1600), from: at * 3200, to: (at + 1) * 3200 };
  }

  it('gives all of the sound, knows its place, and tells of its end', async () => {
    const ended = vi.fn();
    const speaker = playHere(32_000, pieces(12), ended, {
      ...SELF,
      start: instead(`process.stdin.resume()`),
    });
    await expect.poll(() => speaker.at()).toBeGreaterThan(6400);
    await expect.poll(() => ended.mock.calls.length, { timeout: 5000 }).toBe(1);
    // It is played at twice the speed: 12 pieces of 50 ms are 38400 samples of the recording.
    expect(speaker.at()).toBeLessThanOrEqual(38_400);
  });

  it('stops at once, stays where it was, and does not say that it came to the end', async () => {
    const ended = vi.fn();
    const speaker = playHere(32_000, pieces(400), ended, {
      ...SELF,
      start: instead(`process.stdin.resume()`),
    });
    await expect.poll(() => speaker.at()).toBeGreaterThan(3200);
    await speaker.stop();
    const at = speaker.at();
    await new Promise((done) => setTimeout(done, 100));
    expect(speaker.at()).toBe(at);
    expect(ended).not.toHaveBeenCalled();
  });
});

const ffmpeg = await commandOf('ffmpeg', process.env);
describe('the files', () => {
  it('are WAV by the id of the recording, and none is outside of the folder', async () => {
    const files = soundsIn(join(folder, 'sounds'), (id) => (id === 'first' ? Buffer.of(7) : null));
    expect(await files.read('one')).toBeNull();
    expect(await files.read('first')).toEqual(Buffer.of(7));
    await files.write('one', Buffer.of(1, 2));
    await files.write('one', Buffer.of(3));
    expect(await files.read('one')).toEqual(Buffer.of(3));
    expect(readdirSync(join(folder, 'sounds'))).toEqual(['one.wav']);
    await files.remove('one');
    await files.remove('one');
    expect(await files.read('one')).toBeNull();
    await expect(async () => files.read('../one')).rejects.toThrow('no such name');
  });

  it('say the reason of a program that fails', async () => {
    await expect(
      run(process.execPath, ['-e', `console.error('first\\nlast'); process.exit(3)`]),
    ).rejects.toThrow('last');
    const stop = new AbortController();
    const long = run(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], {
      signal: stop.signal,
    });
    stop.abort();
    await expect(long).rejects.toThrow('Stopped.');
  });

  it.skipIf(ffmpeg === null)('are read back from an M4A as they were', async () => {
    const samples = Int16Array.from({ length: 48_000 }, (_, at) => Math.sin(at / 20) * 8000);
    const bytes = await m4aHere(ffmpeg!, { rate: 48_000, samples }, 'Проба');
    const files = soundsIn(folder);
    await files.write('coded', bytes);
    const back = await decodeHere(ffmpeg!, join(folder, 'coded.wav'), 48_000);
    expect(back.samples).toHaveLength(48_000);
    const worst = back.samples
      .subarray(4000, 40_000)
      .reduce((most, value, at) => Math.max(most, Math.abs(value - samples[at + 4000]!)), 0);
    expect(worst).toBeLessThan(400);
    expect(decodeWav(encodeWav(back))).toEqual(back);
  });
});

it('reads the words of whisper.cpp, without its noises', () => {
  const part = (text: string, from: number, to: number): object => ({
    text,
    offsets: { from, to },
  });
  const transcription = [part('', 0, 0), part(' Buy', 100, 400), part(' milk.', 400, 900)];
  expect(
    wordsOf(JSON.stringify({ transcription: [...transcription, part(' [MUSIC]', 900, 2000), 5] })),
  ).toEqual([
    { text: 'Buy', from: 0.1, to: 0.4 },
    { text: 'milk.', from: 0.4, to: 0.9 },
  ]);
  expect(wordsOf('{}')).toEqual([]);
});
