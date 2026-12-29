/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Charge, DeviceSetting } from '@kgx/shell';
import { takes, type HeadsetState, type HeadsetTalk, type TalkHost } from './headset.js';

/**
 * The first language of Sony headphones, such as the WH-1000XM3 and XM4, by the notes of the
 * Gadgetbridge project. The second one says other things in the same envelopes and is not spoken.
 */
export const SONY_SERVICE = '96cc203e-5068-46ad-b32d-e316f5e069ba';

const HEAD = 0x3e;
const TAIL = 0x3c;
const ESCAPE = 0x3d;
const MASK = 0xef;
const ACK = 0x01;
const COMMAND = 0x0c;

const HELLO = 0x00;
const WELCOME = 0x01;
const WELCOME_LENGTH = 4;
const CHARGE_ASK = 0x10;
const CHARGE_ANSWER = 0x11;
const CHARGE_NOTE = 0x13;
const SOUND_ASK = 0x66;
const SOUND_ANSWER = 0x67;
const SOUND_SET = 0x68;
const SOUND_NOTE = 0x69;
const MOST_AMBIENT = 20;

const sum = (body: readonly number[]): number =>
  body.reduce((total, value) => (total + value) & 0xff, 0);

export function sealed(kind: number, turn: number, payload: readonly number[]): Uint8Array {
  const { length } = payload;
  const body = [
    kind,
    turn,
    (length >>> 24) & 0xff,
    (length >>> 16) & 0xff,
    (length >>> 8) & 0xff,
    length & 0xff,
    ...payload,
  ];
  const inside = [...body, sum(body)].flatMap((value) =>
    value === HEAD || value === TAIL || value === ESCAPE ? [ESCAPE, value & MASK] : [value],
  );
  return Uint8Array.from([HEAD, ...inside, TAIL]);
}

export interface Letter {
  readonly kind: number;
  readonly turn: number;
  readonly payload: readonly number[];
}

/** What is between the marks, or nothing when it did not come whole. */
export function opened(inside: readonly number[]): Letter | undefined {
  const plain: number[] = [];
  for (let at = 0; at < inside.length; at += 1) {
    const value = inside[at] ?? 0;
    if (value !== ESCAPE) plain.push(value);
    else {
      at += 1;
      plain.push((inside[at] ?? 0) | (~MASK & 0xff));
    }
  }
  const check = plain.pop();
  const [kind = 0, turn = 0, ...rest] = plain;
  const payload = rest.slice(4);
  const length = rest.slice(0, 4).reduce((total, value) => total * 256 + value, 0);
  return check === sum(plain) && rest.length >= 4 && length === payload.length
    ? { kind, turn, payload }
    : undefined;
}

interface Sound {
  readonly mode: 'off' | 'ambient' | 'wind' | 'cancel';
  /** Whether the model knows the noise of the wind, which has numbers of its own. */
  readonly wind: boolean;
  readonly voice: boolean;
  readonly level: number;
}

function soundOf(payload: readonly number[]): Sound | undefined {
  const [, what, on, family, kind, , voice, level = 0] = payload;
  if (payload.length !== 8 || what !== 0x02) return undefined;
  const wind = family === 0x02;
  let mode: Sound['mode'] = 'off';
  if (on !== 0) {
    if (kind === 0) mode = 'ambient';
    else mode = wind && kind === 1 ? 'wind' : 'cancel';
  }
  return { mode, wind, voice: voice === 1, level: Math.min(level, MOST_AMBIENT) };
}

export function soundLetter({ mode, wind, voice, level }: Sound): readonly number[] {
  const cancel = wind ? 0x02 : 0x01;
  let kind = 0;
  if (mode === 'cancel') kind = cancel;
  else if (mode === 'wind') kind = 0x01;
  return [
    SOUND_SET,
    0x02,
    mode === 'off' ? 0x00 : 0x11,
    wind ? 0x02 : 0x00,
    kind,
    0x01,
    voice ? 1 : 0,
    mode === 'off' || mode === 'ambient' ? level : 0,
  ];
}

const settingsOf = ({ mode, wind, voice, level }: Sound): readonly DeviceSetting[] => [
  {
    id: 'listening',
    kind: 'choice',
    value: mode,
    options: ['off', 'ambient', ...(wind ? ['wind'] : []), 'cancel'],
  },
  { id: 'ambientLevel', kind: 'level', value: level, min: 0, max: MOST_AMBIENT },
  { id: 'voiceFocus', kind: 'switch', value: voice },
];

const charge = (level: number, charging: number): Charge | undefined =>
  level === 0 ? undefined : { level, ...(charging === 1 ? { charging: true } : {}) };

function chargeOf(payload: readonly number[]): HeadsetState['charge'] {
  const [, part, level = 0, charging = 0, other = 0, otherCharging = 0] = payload;
  const first = charge(level, charging);
  if (part === 1) {
    const right = charge(other, otherCharging);
    return { ...(first ? { left: first } : {}), ...(right ? { right } : {}) };
  }
  if (!first) return {};
  return part === 2 ? { case: first } : { whole: first };
}

export function talkToSony({ send, update }: TalkHost): HeadsetTalk {
  let state: HeadsetState = { settings: [] };
  let sound: Sound | undefined;
  let turn = 0;
  /** One letter waits for its answer at a time. */
  let waiting = false;
  let queue: (readonly number[])[] = [];
  let held: number[] | undefined;

  const next = (): void => {
    const letter = waiting ? undefined : queue.shift();
    if (!letter) return;
    waiting = true;
    send(sealed(COMMAND, turn, letter));
  };
  const say = (letter: readonly number[]): void => {
    // Of several changes of the sound that still wait only the last one matters.
    if (letter[0] === SOUND_SET) queue = queue.filter(([code]) => code !== SOUND_SET);
    queue.push(letter);
    next();
  };
  const set = (change: Partial<HeadsetState>): void => {
    state = { ...state, ...change };
    update(state);
  };
  const read = ({ kind, turn: theirs, payload }: Letter): void => {
    if (kind === ACK) {
      if (theirs === turn) return;
      turn = theirs;
      waiting = false;
      next();
      return;
    }
    if (kind !== COMMAND) return;
    send(sealed(ACK, 1 - theirs, []));
    const [code] = payload;
    if (code === WELCOME && payload.length === WELCOME_LENGTH) {
      say([SOUND_ASK, 0x02]);
      // The whole, both sides, and the case: a model answers for what it has.
      for (const part of [0, 1, 2]) say([CHARGE_ASK, part]);
    } else if (code === CHARGE_ANSWER || code === CHARGE_NOTE)
      set({ charge: { ...state.charge, ...chargeOf(payload) } });
    else if (code === SOUND_ANSWER || code === SOUND_NOTE) {
      const heard = soundOf(payload);
      if (!heard) return;
      sound = heard;
      set({ settings: settingsOf(heard) });
    }
  };

  return {
    begin: () => say([HELLO, 0x00]),
    take: (bytes) => {
      for (const value of bytes) {
        if (value === HEAD) held = [];
        else if (value === TAIL) {
          const letter = held && opened(held);
          held = undefined;
          if (letter) read(letter);
        } else if (held && held.length < 4096) held.push(value);
      }
    },
    change: (id, value) => {
      const setting = state.settings.find((one) => one.id === id);
      if (!sound || !setting || !takes(setting, value)) return;
      if (id === 'listening')
        sound = {
          ...sound,
          mode: value === 'off' || value === 'wind' || value === 'cancel' ? value : 'ambient',
        };
      else if (id === 'ambientLevel') sound = { ...sound, level: Math.round(Number(value)) };
      else sound = { ...sound, voice: value === true };
      say(soundLetter(sound));
      set({ settings: settingsOf(sound) });
    },
  };
}
