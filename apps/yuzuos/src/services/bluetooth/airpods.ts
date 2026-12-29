/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Charge, DeviceCharge, DeviceSetting } from '@kgx/shell';
import { takes, type HeadsetState, type HeadsetTalk, type TalkHost } from './headset.js';

/**
 * The language of AirPods, by the notes of the LibrePods project on what goes over the air. Only
 * what the earbuds tell of themselves is offered, so that a model without something never shows it.
 */
export const AIRPODS_PORT = 0x1001;

const bytes = (...values: readonly number[]): Uint8Array => Uint8Array.from(values);
const message = (code: number, ...rest: readonly number[]): Uint8Array =>
  bytes(0x04, 0x00, 0x04, 0x00, code, 0x00, ...rest);

const HELLO = bytes(0, 0, 4, 0, 1, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0);
/** Without this the earbuds take nothing of the adaptive mode. */
const ABLE = message(0x4d, 0xff, 0, 0, 0, 0, 0, 0, 0);
const TELL_ALL = message(0x0f, 0xff, 0xff, 0xfe, 0xff);

const BATTERY = 0x04;
const WEAR = 0x06;
const CONTROL = 0x09;
const DEVICE = 0x1d;
const TALK = 0x4b;

const LISTENING = 0x0d;
const ADAPTIVE_LEVEL = 0x2e;
const ALLOW_OFF = 0x34;
const MODES: Readonly<Record<number, string>> = {
  1: 'off',
  2: 'cancel',
  3: 'ambient',
  4: 'adaptive',
};
const SWITCHES: Readonly<Record<number, string>> = {
  0x0a: 'earDetection',
  0x1b: 'oneBud',
  0x1c: 'crownReversed',
  0x20: 'autoConnect',
  0x25: 'volumeSwipe',
  0x26: 'personalVolume',
  0x28: 'conversation',
  0x31: 'caseSounds',
  [ALLOW_OFF]: 'allowOff',
  0x35: 'sleepDetection',
};
const LEVELS: Readonly<Record<number, string>> = {
  0x1f: 'chimeVolume',
  [ADAPTIVE_LEVEL]: 'adaptiveLevel',
  0x40: 'caseVolume',
};
const SPEEDS = ['normal', 'slow', 'slowest'];
const CHOICES: Readonly<Record<number, readonly [id: string, options: readonly string[]]>> = {
  0x01: ['microphone', ['auto', 'right', 'left']],
  0x17: ['pressSpeed', SPEEDS],
  0x18: ['holdTime', SPEEDS],
  0x23: ['swipeTime', SPEEDS],
};
const ON = 1;
const OFF = 2;

const PARTS: Readonly<Record<number, keyof DeviceCharge>> = {
  0x01: 'whole',
  0x02: 'right',
  0x04: 'left',
  0x08: 'case',
};
const CHARGING = 1;
const GONE = 4;
const IN_EAR = 0;

function chargeOf(body: Uint8Array): DeviceCharge {
  const charge: { -readonly [Part in keyof DeviceCharge]: Charge } = {};
  const count = body[0] ?? 0;
  for (let index = 0; index < count; index += 1) {
    const [part = 0, , level = 0, status = 0] = body.subarray(1 + index * 5, 6 + index * 5);
    const name = PARTS[part];
    if (!name || status === GONE || level > 100) continue;
    charge[name] = { level, ...(status === CHARGING ? { charging: true } : {}) };
  }
  return charge;
}

/** The sound while the wearer speaks: 1 and 2 leave little, 3 and from 8 on all of it. */
function talkOf(level: number): number {
  if (level === 1 || level === 2) return 0.2;
  return level === 3 || level >= 8 || level === 0 ? 1 : 0.6;
}

/** The texts one after another, each with a zero at its end. */
const textsOf = (body: Uint8Array): readonly string[] => new TextDecoder().decode(body).split('\0');

export function talkToAirPods({ send, update }: TalkHost): HeadsetTalk {
  let state: HeadsetState = { settings: [] };
  const known = new Map<number, number>();

  const settings = (): readonly DeviceSetting[] => {
    const all: DeviceSetting[] = [];
    for (const [code, value] of known) {
      const level = LEVELS[code];
      const name = SWITCHES[code];
      const choice = CHOICES[code];
      if (code === LISTENING) {
        const mode = MODES[value];
        if (mode === undefined) continue;
        const options = [
          ...(known.get(ALLOW_OFF) !== OFF || mode === 'off' ? ['off'] : []),
          'ambient',
          ...(known.has(ADAPTIVE_LEVEL) || mode === 'adaptive' ? ['adaptive'] : []),
          'cancel',
        ];
        all.push({ id: 'listening', kind: 'choice', value: mode, options });
      } else if (level !== undefined) {
        if (value <= 100) all.push({ id: level, kind: 'level', value, min: 0, max: 100 });
      } else if (name !== undefined) {
        // Another value than these two says that the model has no such thing.
        if (value === ON || value === OFF)
          all.push({ id: name, kind: 'switch', value: value === ON });
      } else if (choice) {
        const [id, options] = choice;
        const now = options[value];
        if (now !== undefined) all.push({ id, kind: 'choice', value: now, options });
      }
    }
    return all;
  };
  const set = (change: Partial<HeadsetState>): void => {
    state = { ...state, ...change };
    update(state);
  };
  const codeOf = (id: string): number | undefined =>
    id === 'listening'
      ? LISTENING
      : [...known.keys()].find(
          (code) => SWITCHES[code] === id || LEVELS[code] === id || CHOICES[code]?.[0] === id,
        );

  return {
    begin: () => {
      send(HELLO);
      send(ABLE);
      send(TELL_ALL);
    },
    take: (packet) => {
      if (packet.length < 7 || packet[0] !== 0x04 || packet[2] !== 0x04) return;
      const code = (packet[4] ?? 0) | ((packet[5] ?? 0) << 8);
      const body = packet.subarray(6);
      const [first = 0, second = 0] = body;
      if (code === BATTERY) set({ charge: { ...state.charge, ...chargeOf(body) } });
      else if (code === WEAR && body.length >= 2)
        set({ worn: first === IN_EAR && second === IN_EAR });
      else if (code === CONTROL && body.length >= 2) {
        known.set(first, second);
        set({ settings: settings() });
      } else if (code === TALK && body.length >= 4) set({ talk: talkOf(body[3] ?? 0) });
      else if (code === DEVICE) {
        // The name, the number of the model, the maker, the serial number, and the software.
        const version = textsOf(body)[4];
        if (version && /^[\w.]{2,20}$/.test(version)) set({ version });
      }
    },
    change: (id, value) => {
      const setting = state.settings.find((one) => one.id === id);
      const code = codeOf(id);
      if (!setting || code === undefined || !takes(setting, value)) return;
      let raw: number;
      if (typeof value === 'boolean') raw = value ? ON : OFF;
      else if (typeof value === 'number') raw = Math.round(value);
      else if (code === LISTENING)
        raw = Number(Object.keys(MODES).find((mode) => MODES[Number(mode)] === value));
      else raw = CHOICES[code]?.[1].indexOf(value) ?? 0;
      send(message(CONTROL, code, raw, 0, 0, 0));
      // The earbuds say it again only when they have taken it, and may be slow to.
      known.set(code, raw);
      set({ settings: settings() });
    },
  };
}
