/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { describe, expect, it, vi } from 'vitest';
import { openSpeech, scaleOf, voicesOf } from '../../src/services/speech/dispatcher.js';
import type { Spawn } from '../../src/services/voice/run.js';

const TABLE = `                NAME             LANGUAGE            VARIANT
        English (America)+Alex                en-US               Alex
                      Russian                   ru               none
`;

function speaker() {
  const children: (EventEmitter & { kill: () => boolean })[] = [];
  const start = vi.fn((_command: string, _args: readonly string[]): ReturnType<Spawn> => {
    const child = Object.assign(new EventEmitter(), {
      stdin: new PassThrough(),
      stdout: new PassThrough(),
      stderr: new PassThrough(),
      kill: vi.fn(() => true),
    });
    children.push(child);
    return child as never;
  });
  return { children, start };
}

describe('Speech Dispatcher', () => {
  const voices = voicesOf(TABLE);
  it('tells its voices in a table', () => {
    expect(voices.map(({ id, language }) => [id, language])).toEqual([
      ['English (America)+Alex', 'en-US'],
      ['Russian', 'ru'],
    ]);
    expect(voicesOf('')).toEqual([]);
  });
  it('has scales of its own', () => {
    expect([0.25, 0.5, 1, 1.5, 2, 3].map(scaleOf)).toEqual([-100, -100, 0, 50, 100, 100]);
  });
  it('speaks one thing at a time to its end', async () => {
    const { children, start } = speaker();
    const speech = openSpeech('spd-say', voices, start);
    const first = speech.speak({ text: '-- One', voice: 'Russian', rate: 1.5 });
    expect(start.mock.calls[0]?.[1].join(' ')).toBe(
      '--wait --rate 50 --pitch 0 --volume 100 --language ru --synthesis-voice Russian -- -- One',
    );
    expect(speech.state().speaking).toBe(true);
    const second = speech.speak({ text: 'Two', language: 'en-CA' });
    expect(await first).toBe(false);
    expect(start.mock.calls[1]?.[1]).toEqual(['--cancel']);
    expect(speech.state().speaking).toBe(true);
    children[2]?.emit('close', 0);
    expect(await second).toBe(true);
    expect(speech.state().speaking).toBe(false);
  });
  it('says why it is silent', async () => {
    const { children, start } = speaker();
    const said = openSpeech('spd-say', [], start).speak({ text: 'One' });
    children[0]?.emit('close', 1);
    await expect(said).rejects.toThrow('spd-say ended with 1.');
  });
});
