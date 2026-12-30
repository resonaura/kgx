/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { DeviceSetting } from '@kgx/shell';
import { AIRPODS_PORT, talkToAirPods } from './airpods.js';
import type { HeadsetState, HeadsetTalk, TalkHost } from './headset.js';
import type { Line, LineTarget, OpenLine } from './line.js';
import { APPLE, modelOf, numbersOf } from './models.js';
import { channelIn, SDP_PORT, searchFor, searchPart } from './sdp.js';
import { SONY_SERVICE, talkToSony } from './sony.js';

/** What tells which language a device speaks. */
export interface HeadsetDevice {
  readonly id: string;
  readonly address: string;
  readonly modalias: string;
  readonly services: readonly string[];
}

/** Headphones that say more than Bluetooth itself does. */
export interface Headsets {
  /** The devices that are connected now. */
  readonly follow: (devices: readonly HeadsetDevice[]) => void;
  readonly stateOf: (id: string) => HeadsetState | undefined;
  readonly change: (id: string, setting: string, value: DeviceSetting['value']) => void;
  /** Whether AirPods are spoken with in their own language. */
  readonly useAirPods?: (on: boolean) => void;
  readonly subscribe: (listener: () => void) => () => void;
  readonly stop: () => void;
}

/** A device that was just connected may not listen yet. */
export const AGAIN_MS = 3000;
const TRIES = 4;
/** An answer of a service search that never ends is not waited for. */
const MOST_ANSWER = 65_536;

type Language = 'airpods' | 'sony';

export function languageOf({ modalias, services }: HeadsetDevice): Language | undefined {
  const numbers = numbersOf(modalias);
  const { kind } = modelOf(modalias);
  if (numbers?.source === 'bluetooth' && numbers.vendor === APPLE && kind !== undefined)
    return 'airpods';
  return services.some((uuid) => uuid.toLowerCase() === SONY_SERVICE) ? 'sony' : undefined;
}

/** Asks a device where a service of it is. */
function searchChannel(
  openLine: OpenLine,
  address: string,
  uuid: string,
  found: (channel: number | undefined, error?: Error) => void,
): Line {
  let answer = new Uint8Array();
  let over = false;
  const end = (channel?: number, error?: Error): void => {
    if (over) return;
    over = true;
    line.close();
    found(channel, error);
  };
  const line = openLine(
    { kind: 'l2cap', address, port: SDP_PORT },
    {
      open: () => line.send(searchFor(uuid)),
      data: (packet) => {
        const part = searchPart(packet);
        if (!part || answer.length + part.bytes.length > MOST_ANSWER) {
          end(undefined, new Error('The device does not say where its service is'));
          return;
        }
        const all = new Uint8Array(answer.length + part.bytes.length);
        all.set(answer);
        all.set(part.bytes, answer.length);
        answer = all;
        if (part.rest.length > 0) line.send(searchFor(uuid, 1, part.rest));
        else end(channelIn(answer));
      },
      close: (error) => end(undefined, error ?? new Error('The device ended the line')),
    },
  );
  return {
    send: line.send,
    close: () => {
      over = true;
      line.close();
    },
  };
}

interface Talking {
  readonly address: string;
  readonly close: () => void;
  readonly change: HeadsetTalk['change'];
  state: HeadsetState | undefined;
}

export interface HeadsetsOptions {
  readonly openLine: OpenLine;
  readonly report: (message: string) => void;
}

/** Speaks with every connected device whose language is known. Only one program may do so. */
export function createHeadsets({ openLine, report }: HeadsetsOptions): Headsets {
  const talking = new Map<string, Talking>();
  const listeners = new Set<() => void>();
  const tell = (): void => {
    for (const listener of listeners) listener();
  };

  const begin = ({ id, address }: HeadsetDevice, language: Language): void => {
    let line: Line | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let talk: HeadsetTalk | undefined;
    let left = TRIES;
    let over = false;
    const again = (error: Error | undefined): void => {
      if (over) return;
      talk = undefined;
      if (one.state) {
        one.state = undefined;
        tell();
      }
      left -= 1;
      if (left > 0) timer = setTimeout(start, AGAIN_MS);
      else report(`Headphones do not answer: ${error?.message ?? 'the line ended'}`);
    };
    const speak = (target: LineTarget, make: (host: TalkHost) => HeadsetTalk): void => {
      const own = openLine(target, {
        open: () => {
          talk = make({
            send: own.send,
            update: (state) => {
              if (over) return;
              // It speaks: a line that ends later is begun again as often as the first one.
              left = TRIES;
              one.state = state;
              tell();
            },
          });
          talk.begin();
        },
        data: (bytes) => talk?.take(bytes),
        close: again,
      });
      line = own;
    };
    const start = (): void => {
      if (language === 'airpods') {
        speak({ kind: 'l2cap', address, port: AIRPODS_PORT }, talkToAirPods);
        return;
      }
      line = searchChannel(openLine, address, SONY_SERVICE, (channel, error) => {
        if (channel === undefined) again(error);
        else if (!over) speak({ kind: 'rfcomm', address, port: channel }, talkToSony);
      });
    };
    const one: Talking = {
      address,
      state: undefined,
      change: (setting, value) => talk?.change(setting, value),
      close: () => {
        over = true;
        clearTimeout(timer);
        line?.close();
      },
    };
    talking.set(id, one);
    start();
  };
  const end = (id: string): void => {
    const one = talking.get(id);
    talking.delete(id);
    one?.close();
    if (one?.state) tell();
  };

  let airPods = true;
  let last: readonly HeadsetDevice[] = [];
  const follow = (devices: readonly HeadsetDevice[]): void => {
    last = devices;
    const wanted = devices.flatMap((device) => {
      const language = languageOf(device);
      return language === undefined || (language === 'airpods' && !airPods)
        ? []
        : [{ device, language }];
    });
    for (const id of talking.keys()) if (!wanted.some(({ device }) => device.id === id)) end(id);
    for (const { device, language } of wanted) if (!talking.has(device.id)) begin(device, language);
  };

  return {
    follow,
    useAirPods: (on) => {
      if (airPods === on) return;
      airPods = on;
      follow(last);
    },
    stateOf: (id) => talking.get(id)?.state,
    change: (id, setting, value) => talking.get(id)?.change(setting, value),
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    stop: () => {
      for (const id of talking.keys()) end(id);
      listeners.clear();
    },
  };
}
