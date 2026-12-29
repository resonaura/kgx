/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import {
  firstSound,
  firstVoice,
  openVoice,
  VoiceSession,
  type Listener,
  type VoiceHost,
} from '../../src/programs/voice/index.js';
import { readVoiceText, writeVoice } from '../../src/programs/voice/library/read.js';
import type { Word } from '../../src/programs/voice/library/types.js';
import {
  clockOf,
  nextName,
  recordingsIn,
  wordsWith,
  wordsWithout,
} from '../../src/programs/voice/library/view.js';
import { exportRecording } from '../../src/programs/voice/out.js';
import { decodeWav, encodeWav } from '../../src/programs/voice/sound/wav.js';

const NOW = Date.UTC(2026, 11, 29, 12);
const DAY = 86_400_000;

function made(
  allowed = true,
  words?: (heard: (words: readonly Word[]) => void) => void,
): {
  session: VoiceSession;
  files: Map<string, Uint8Array>;
  saved: Map<string, Uint8Array>;
  say: (seconds: number) => void;
  leave: () => void;
  text: () => string | null;
  open: () => boolean;
  pass: (time: number) => void;
} {
  let text: string | null = null;
  let listener: Listener | null = null;
  let rate = 0;
  let now = NOW;
  const files = new Map<string, Uint8Array>();
  const saved = new Map<string, Uint8Array>();
  const host: VoiceHost = {
    files: {
      read: async (id) => files.get(id) ?? firstSound(id),
      write: async (id, bytes) => void files.set(id, bytes),
      remove: async (id) => void files.delete(id),
    },
    listen: async (asked, given) => {
      if (!allowed) return null;
      rate = asked;
      listener = given;
      return { stop: () => void (listener = null) };
    },
    play: () => ({ at: () => 0, stop: () => undefined }),
    save: async (name, bytes) => {
      saved.set(name, bytes);
      return true;
    },
    pick: async () => null,
    rest: async () => undefined,
    ...(words
      ? {
          speech: {
            live: (_: string, heard: (words: readonly Word[]) => void) => {
              words(heard);
              return { stop: () => undefined };
            },
          },
        }
      : {}),
  };
  const store = openVoice({ load: () => text, save: (next) => void (text = next) }, () =>
    firstVoice(NOW),
  );
  return {
    session: new VoiceSession(store, host, () => now),
    files,
    saved,
    say: (seconds) => listener?.heard(new Int16Array(Math.round(seconds * rate)).fill(4000)),
    leave: () => listener?.gone(),
    text: () => text,
    open: () => listener !== null,
    pass: (time) => void (now += time),
  };
}
const secondsIn = (bytes: Uint8Array | undefined): number => {
  const sound = bytes && decodeWav(bytes);
  return sound ? sound.samples.length / sound.rate : 0;
};

describe('recording', () => {
  it('goes on after a pause, is kept as a file, and gets a name', async () => {
    const { session, files, say, open } = made();
    await session.record();
    say(1);
    expect(session.view.state().taking).toBe('yes');
    await session.pause();
    expect(open()).toBe(false);
    await session.resume();
    say(0.5);
    await session.done();
    expect(open()).toBe(false);
    const recording = session.current()!;
    expect(session.view.state().taking).toBe('no');
    expect(recording.seconds).toBeCloseTo(1.5);
    expect(recording.made).toBe(NOW);
    expect(secondsIn(files.get(recording.id))).toBeCloseTo(1.5);
    expect(nextName(session.library)).not.toBe(recording.name);
  });

  it('says so when the microphone is not allowed, and leaves nothing behind', async () => {
    const { session, files } = made(false);
    const before = session.library.recordings.length;
    await session.record();
    expect(session.view.state().taking).toBe('no');
    expect(session.view.state().trouble).not.toBeNull();
    expect(session.library.recordings).toHaveLength(before);
    expect(files.size).toBe(0);
  });

  it('keeps what was said when the microphone is taken away', async () => {
    const { session, files, say, leave } = made();
    await session.record();
    say(2);
    leave();
    await expect.poll(() => session.view.state().taking).toBe('paused');
    await session.done();
    expect(secondsIn(files.get(session.current()!.id))).toBeCloseTo(2);
  });

  it('writes the words down while they are said', async () => {
    const { session, say } = made(true, (heard) =>
      setTimeout(() => heard([{ text: 'hello', from: 0.1, to: 0.5 }]), 0),
    );
    session.prefer({ transcribe: true });
    await session.record();
    say(1);
    await expect.poll(() => session.current()?.words?.length).toBe(1);
    await session.done();
    expect(session.current()!.words).toEqual([{ text: 'hello', from: 0.1, to: 0.5 }]);
  });
});

describe('editing', () => {
  async function opened(): Promise<ReturnType<typeof made>> {
    const all = made();
    await all.session.record();
    all.say(4);
    await all.session.done();
    all.session.startEditing();
    return all;
  }
  const seconds = (session: VoiceSession): number | undefined => session.view.state().tape?.seconds;

  it('trims to a part, and takes it back and forth', async () => {
    const { session, files } = await opened();
    session.select({ from: 1, to: 3 });
    session.trim();
    expect(seconds(session)).toBeCloseTo(2);
    session.undo();
    expect(seconds(session)).toBeCloseTo(4);
    session.redo();
    expect(seconds(session)).toBeCloseTo(2);
    await session.endEditing(true);
    expect(secondsIn(files.get(session.current()!.id))).toBeCloseTo(2);
    expect(session.current()!.seconds).toBeCloseTo(2);
  });

  it('deletes a part, and is as before when it is not kept', async () => {
    const { session, files } = await opened();
    session.select({ from: 1, to: 3 });
    session.cut();
    expect(seconds(session)).toBeCloseTo(2, 1);
    await session.endEditing(false);
    expect(session.current()!.seconds).toBeCloseTo(4);
    expect(secondsIn(files.get(session.current()!.id))).toBeCloseTo(4);
  });

  it('records over a part', async () => {
    const { session, say } = await opened();
    session.seek(1);
    await session.resume();
    say(1);
    await session.pause();
    expect(seconds(session)).toBeCloseTo(4);
    session.seek(3.5);
    await session.resume();
    say(1.5);
    await session.pause();
    expect(seconds(session)).toBeCloseTo(5);
  });
});

describe('the library', () => {
  it('forgets deleted recordings with their sound when their time has passed', async () => {
    const { session, files, say, pass } = made();
    await session.record();
    say(1);
    await session.done();
    const { id } = session.current()!;
    session.shelf.remove([id]);
    expect(recordingsIn(session.library, 'deleted', '').map((one) => one.id)).toEqual([id]);
    session.shelf.recover([id]);
    expect(recordingsIn(session.library, 'deleted', '')).toHaveLength(0);
    session.shelf.remove([id]);
    pass(29 * DAY);
    session.shelf.sweep();
    expect(session.recording(id)).toBeDefined();
    pass(2 * DAY);
    session.shelf.sweep();
    await expect.poll(() => files.has(id)).toBe(false);
    expect(session.recording(id)).toBeUndefined();
  });

  it('copies a recording with its sound', async () => {
    const { session, files } = made();
    const before = session.library.recordings.length;
    await session.shelf.duplicate('first-strings');
    expect(session.library.recordings).toHaveLength(before + 1);
    expect(secondsIn(files.get(session.current()!.id))).toBeCloseTo(
      session.recording('first-strings')!.seconds,
      1,
    );
  });

  it('comes back from its text, and is left alone when it cannot be read', () => {
    const library = firstVoice(NOW);
    expect(readVoiceText(writeVoice(library))).toEqual(library);
    expect(readVoiceText('{')).toBeNull();
    expect(readVoiceText('[]')).toBeNull();
  });

  it('exports a WAV, and an MP3', async () => {
    const { session, saved } = made();
    await exportRecording(session, 'first-strings', 'wav', 'A/B');
    await exportRecording(session, 'first-strings', 'mp3', 'Song');
    expect(secondsIn(saved.get('A-B.wav'))).toBeCloseTo(9.4, 1);
    expect(saved.get('Song.mp3')?.[0]).toBe(0xff);
    expect(session.view.state()).toMatchObject({ busy: null, trouble: null });
  });
});

describe('words and times', () => {
  const words: readonly Word[] = [
    { text: 'Buy', from: 0, to: 0.4 },
    { text: 'fresh', from: 0.5, to: 0.9 },
    { text: 'bread,', from: 1, to: 1.4 },
    { text: 'please', from: 1.5, to: 2 },
  ];
  it('are found across words, however they are written', () => {
    expect(wordsWith(words, 'FRESH bre').map(({ text }) => text)).toEqual(['fresh']);
    expect(wordsWith(words, 'milk')).toEqual([]);
  });
  it('move when a part is cut out', () => {
    expect(wordsWithout(words, 0.5, 1)).toEqual([
      words[0],
      { text: 'bread,', from: 0.5, to: expect.closeTo(0.9) },
      { text: 'please', from: 1, to: 1.5 },
    ]);
  });
  it('are told as a clock', () => {
    expect(clockOf(12.45)).toBe('00:12.45');
    expect(clockOf(3725, false)).toBe('1:02:05');
    expect(clockOf(65, false)).toBe('1:05');
  });
});

it('has the first sounds as WAV', () => {
  for (const { id, seconds } of firstVoice(NOW).recordings) {
    const sound = decodeWav(firstSound(id)!)!;
    expect(sound.samples.length / sound.rate).toBeCloseTo(seconds, 1);
    expect(encodeWav(sound)).toEqual(firstSound(id));
  }
});
