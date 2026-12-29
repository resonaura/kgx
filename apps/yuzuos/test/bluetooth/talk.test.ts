/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { talkToAirPods } from '../../src/services/bluetooth/airpods.js';
import type { HeadsetState, HeadsetTalk, TalkHost } from '../../src/services/bluetooth/headset.js';
import { channelIn, searchFor, searchPart } from '../../src/services/bluetooth/sdp.js';
import {
  opened,
  sealed,
  SONY_SERVICE,
  soundLetter,
  talkToSony,
} from '../../src/services/bluetooth/sony.js';

const hex = (bytes: Uint8Array): string => Buffer.from(bytes).toString('hex');
const bytes = (text: string): Uint8Array =>
  Uint8Array.from(Buffer.from(text.replaceAll(' ', ''), 'hex'));

function speak(make: (host: TalkHost) => HeadsetTalk) {
  const sent: string[] = [];
  let state: HeadsetState = { settings: [] };
  const talk = make({
    send: (packet) => void sent.push(hex(packet)),
    update: (next) => void (state = next),
  });
  return {
    talk,
    sent,
    hear: (text: string) => talk.take(bytes(text)),
    state: () => state,
    setting: (id: string) => state.settings.find((one) => one.id === id),
  };
}

describe('AirPods', () => {
  it('greets them and asks them to tell everything', () => {
    const { talk, sent } = speak(talkToAirPods);
    talk.begin();
    expect(sent).toEqual([
      '00000400010002000000000000000000',
      '040004004d00ff00000000000000',
      '040004000f00fffffeff',
    ]);
  });

  it('reads the charge of each part that is there', () => {
    const { hear, state } = speak(talkToAirPods);
    hear('04 00 04 00 04 00 03  02 01 64 02 01  04 01 63 01 01  08 01 11 02 01');
    expect(state().charge).toEqual({
      right: { level: 100 },
      left: { level: 99, charging: true },
      case: { level: 17 },
    });
    // The case is closed: what it said last still stands.
    hear('04 00 04 00 04 00 01  08 01 00 04 01');
    expect(state().charge?.case).toEqual({ level: 17 });
  });

  it('offers only what they say that they have, and sends the change', () => {
    const { talk, hear, sent, setting } = speak(talkToAirPods);
    talk.change('listening', 'cancel');
    expect(sent).toEqual([]);
    hear('04 00 04 00 09 00 0d 03 00 00 00');
    expect(setting('listening')).toMatchObject({
      value: 'ambient',
      options: ['off', 'ambient', 'cancel'],
    });
    talk.change('listening', 'adaptive');
    expect(sent).toEqual([]);
    hear('04 00 04 00 09 00 2e 32 00 00 00');
    hear('04 00 04 00 09 00 34 02 00 00 00');
    expect(setting('listening')).toMatchObject({ options: ['ambient', 'adaptive', 'cancel'] });
    talk.change('listening', 'adaptive');
    talk.change('adaptiveLevel', 80);
    talk.change('adaptiveLevel', 800);
    expect(sent).toEqual(['0400040009000d04000000', '0400040009002e50000000']);
    expect(setting('listening')?.value).toBe('adaptive');
  });

  it('knows switches and choices, and nothing for a value that it does not know', () => {
    const { talk, hear, sent, setting } = speak(talkToAirPods);
    hear('04 00 04 00 09 00 28 01 00 00 00');
    hear('04 00 04 00 09 00 01 02 00 00 00');
    hear('04 00 04 00 09 00 26 00 00 00 00');
    hear('04 00 04 00 09 00 77 01 00 00 00');
    expect(setting('conversation')).toEqual({ id: 'conversation', kind: 'switch', value: true });
    expect(setting('microphone')).toMatchObject({ value: 'left' });
    expect(setting('personalVolume')).toBeUndefined();
    talk.change('conversation', false);
    talk.change('conversation', 'loud');
    talk.change('microphone', 'right');
    expect(sent).toEqual(['04000400090028020000 00'.replace(' ', ''), '0400040009000101000000']);
  });

  it('notices the ear and the voice, and passes over what is broken', () => {
    const { hear, state } = speak(talkToAirPods);
    hear('04 00 04 00 06 00 00 00');
    expect(state().worn).toBe(true);
    hear('04 00 04 00 06 00 00 01');
    expect(state().worn).toBe(false);
    hear('04 00 04 00 4b 00 02 00 01 01');
    expect(state().talk).toBe(0.2);
    hear('04 00 04 00 4b 00 02 00 01 08');
    expect(state().talk).toBe(1);
    const before = state();
    for (const odd of ['', '04', '04 00 04 00 09 00', 'ff ff ff ff ff ff ff ff']) hear(odd);
    expect(state()).toBe(before);
  });
});

describe('Sony', () => {
  const COMMAND = 0x0c;
  const letter = (turn: number, ...payload: readonly number[]) =>
    hex(sealed(COMMAND, turn, payload));
  const ack = (turn: number) => hex(sealed(1, turn, []));
  const welcomed = () => {
    const spoken = speak(talkToSony);
    spoken.talk.begin();
    expect(spoken.sent).toEqual(['3e0c0000000002000 00e3c'.replace(' ', '')]);
    spoken.hear(ack(1));
    spoken.hear(letter(0, 1, 0, 0x40, 0x10));
    return spoken;
  };

  it('hides the marks inside a letter and finds a broken one', () => {
    const packet = sealed(COMMAND, 0, [0x3c, 0x3d, 0x3e, 0xff]);
    expect(hex(packet)).toBe('3e0c0000000004' + '3d2c3d2d3d2e' + 'ff' + 'c6' + '3c');
    const inside = Array.from(packet.subarray(1, -1));
    expect(opened(inside)).toEqual({ kind: COMMAND, turn: 0, payload: [0x3c, 0x3d, 0x3e, 0xff] });
    expect(opened(inside.with(-1, 0))).toBeUndefined();
    expect(opened([])).toBeUndefined();
  });

  it('asks one thing after another, and answers what comes', () => {
    const { sent, hear, state } = welcomed();
    // The welcome is acknowledged, and the first question goes with the next turn.
    expect(sent.slice(1)).toEqual([ack(1), letter(1, 0x66, 2)]);
    hear(ack(0));
    expect(sent.at(-1)).toBe(letter(0, 0x10, 0));
    // The same answer again is no leave to go on.
    hear(ack(0));
    expect(sent).toHaveLength(4);
    hear(letter(1, 0x11, 0, 70, 1));
    expect(state().charge).toEqual({ whole: { level: 70, charging: true } });
    hear(letter(0, 0x13, 1, 60, 0, 55, 1));
    expect(state().charge).toMatchObject({
      left: { level: 60 },
      right: { level: 55, charging: true },
    });
  });

  it('knows the sound around, and sends the last of several changes', () => {
    const { talk, sent, hear, setting } = welcomed();
    hear(letter(1, 0x67, 2, 1, 2, 0, 1, 1, 12));
    expect(setting('listening')).toMatchObject({
      value: 'ambient',
      options: ['off', 'ambient', 'wind', 'cancel'],
    });
    expect(setting('ambientLevel')?.value).toBe(12);
    expect(setting('voiceFocus')?.value).toBe(true);
    const before = sent.length;
    talk.change('ambientLevel', 5);
    talk.change('ambientLevel', 6);
    talk.change('listening', 'cancel');
    expect(sent).toHaveLength(before);
    for (const turn of [0, 1, 0, 1, 0]) hear(ack(turn));
    const sound = sent.filter((packet) => packet.includes('0000000868'));
    expect(sound).toHaveLength(1);
    expect(sound[0]).toContain('6802110202010100');
    // A model without wind has another number for the same.
    expect(soundLetter({ mode: 'cancel', wind: false, voice: false, level: 9 })).toEqual([
      0x68, 2, 0x11, 0, 1, 1, 0, 0,
    ]);
  });

  it('takes a letter in pieces', () => {
    const { talk, state } = welcomed();
    for (const value of bytes(letter(1, 0x11, 0, 40, 0))) talk.take(Uint8Array.of(value));
    expect(state().charge).toEqual({ whole: { level: 40 } });
  });
});

describe('the search for a service', () => {
  it('asks for the protocols of one service', () => {
    expect(hex(searchFor(SONY_SERVICE))).toBe(
      '06000100 1b'.replace(' ', '') +
        '35111c96cc203e506846adb32de316f5e069ba' +
        'ffff' +
        '3503090004' +
        '00',
    );
  });

  it('finds the channel in the answer, and not in a broken one', () => {
    // A list of one record: the protocols L2CAP, and RFCOMM on channel 9.
    const list = bytes('35 13 35 11 09 0004 35 0c 35 03 19 0100 35 05 19 0003 08 09');
    expect(channelIn(list)).toBe(9);
    expect(channelIn(list.slice(0, 12))).toBeUndefined();
    expect(channelIn(bytes('3500'))).toBeUndefined();
    const packet = Uint8Array.of(7, 0, 1, 0, 0, 0, list.length, ...list, 2, 0xaa, 0xbb);
    expect(searchPart(packet)).toEqual({ bytes: list, rest: [0xaa, 0xbb] });
    expect(searchPart(packet.slice(0, 12))).toBeUndefined();
  });
});
