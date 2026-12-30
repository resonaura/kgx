/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createValue, type SpeechPort, type SpeechState } from '@kgx/desktop';
import { RemoteSpeech } from '../../src/services/speech/remote.js';
import { serveVoice } from '../../src/services/speech/server.js';

let folder = '';
let path = '';
const servers: { close: () => void }[] = [];
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'voice-'));
  path = join(folder, 'voice');
});
afterEach(async () => {
  for (const server of servers.splice(0)) server.close();
  await rm(folder, { recursive: true });
});

/** A voice whose words end when the test says so. */
function voice() {
  const value = createValue<SpeechState>({ voices: [], speaking: false });
  const said: string[] = [];
  let end: ((whole: boolean) => void) | undefined;
  const speech: SpeechPort = {
    state: value.state,
    subscribe: value.subscribe,
    speak: ({ text }) => {
      speech.stop();
      if (text === 'bad') return Promise.reject(new Error('I cannot say this.'));
      said.push(text);
      return new Promise((done) => (end = done));
    },
    stop: vi.fn(() => {
      end?.(false);
      end = undefined;
    }),
  };
  return { speech, said, finish: () => end?.(true) };
}
const serve = async (speech: SpeechPort, restMs = 60_000, rest = vi.fn()) => {
  const server = await serveVoice({ path, speech, restMs, rest });
  if (server) servers.push(server);
  return server;
};

it('starts the voice when it is not there, and hears when it has spoken', async () => {
  const { speech, said, finish } = voice();
  // What a crash leaves behind.
  await writeFile(path, '');
  const start = vi.fn(() => void serve(speech));
  const remote = new RemoteSpeech(path, start);
  const heard = remote.speak({ text: 'Hello' });
  expect(remote.state().speaking).toBe(true);
  await vi.waitFor(() => expect(said).toEqual(['Hello']));
  finish();
  expect(await heard).toBe(true);
  expect(remote.state().speaking).toBe(false);
  const again = remote.speak({ text: 'Again' });
  await vi.waitFor(() => expect(said).toHaveLength(2));
  finish();
  expect(await again).toBe(true);
  expect(start).toHaveBeenCalledTimes(1);
});

it('ends what is said, also for another program', async () => {
  const { speech, said } = voice();
  await serve(speech);
  const [one, two] = [new RemoteSpeech(path, vi.fn()), new RemoteSpeech(path, vi.fn())];
  const first = one.speak({ text: 'First' });
  await vi.waitFor(() => expect(said).toEqual(['First']));
  const second = two.speak({ text: 'Second' });
  expect(await first).toBe(false);
  // It is no more the turn of the first one, so that it ends nothing.
  one.stop();
  await vi.waitFor(() => expect(said).toEqual(['First', 'Second']));
  two.stop();
  expect(await second).toBe(false);
  await vi.waitFor(() => expect(speech.stop).toHaveBeenCalledTimes(3));
});

it('hands on why it could not speak', async () => {
  await serve(voice().speech);
  const remote = new RemoteSpeech(path, vi.fn());
  await expect(remote.speak({ text: 'bad' })).rejects.toThrow('I cannot say this.');
  expect(remote.state().speaking).toBe(false);
});

it('goes to rest when nobody speaks, and there is only one', async () => {
  const { speech, said, finish } = voice();
  const rest = vi.fn();
  await serve(speech, 60, rest);
  expect(await serve(speech)).toBeUndefined();
  const heard = new RemoteSpeech(path, vi.fn()).speak({ text: 'Long' });
  await vi.waitFor(() => expect(said).toEqual(['Long']));
  await new Promise((done) => setTimeout(done, 120));
  expect(rest).not.toHaveBeenCalled();
  finish();
  await heard;
  await vi.waitFor(() => expect(rest).toHaveBeenCalled());
});
