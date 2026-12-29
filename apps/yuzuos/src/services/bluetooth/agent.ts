/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { DBusError, type DBusInterface } from '@kgx/platform-desktop';
import type { PairQuestion } from '@kgx/shell';
import { number, text } from '../bus.js';

export const AGENT_PATH = '/org/yuzuos/BluetoothAgent';
/** This computer has a screen and keys, so that it can take part in every way of pairing. */
export const ABILITY = 'KeyboardDisplay';

const rejected = (): DBusError =>
  new DBusError('org.bluez.Error.Rejected', 'The person did not agree');
const digits = (value: unknown): string => String(number(value)).padStart(6, '0');

export interface AgentHost {
  readonly nameOf: (device: string) => string;
  /** Whether the device is paired, and so may use what it offers without a question. */
  readonly trusted: (device: string) => boolean;
  /** The service ends, and knows no agent when it starts anew. */
  readonly released: () => void;
  readonly show: (question: PairQuestion | undefined) => void;
}

interface Waiting {
  readonly question: PairQuestion;
  readonly settle: (answer: string | undefined) => void;
}

/** Answers BlueZ when a device wants something of the person. */
export function createAgent({ nameOf, trusted, released, show }: AgentHost): {
  readonly face: DBusInterface;
  readonly answer: (yes: boolean, code?: string) => void;
  readonly clear: () => void;
} {
  let waiting: Waiting | undefined;
  const settle = (answer: string | undefined): void => {
    const before = waiting;
    waiting = undefined;
    show(undefined);
    before?.settle(answer);
  };
  const ask = (device: unknown, kind: PairQuestion['kind'], code?: string): Promise<string> => {
    settle(undefined);
    const question: PairQuestion = {
      device: nameOf(text(device)),
      kind,
      ...(code === undefined ? {} : { code }),
    };
    return new Promise((resolve, reject) => {
      waiting = {
        question,
        settle: (answer) => (answer === undefined ? reject(rejected()) : resolve(answer)),
      };
      show(question);
    });
  };
  /** The code is only shown: BlueZ goes on at once, and says when it is over. */
  const tell = (device: unknown, code: string): [] => {
    ask(device, 'show', code).catch(() => undefined);
    return [];
  };
  const nothing = (): [] => {
    settle(undefined);
    return [];
  };
  return {
    clear: () => settle(undefined),
    answer: (yes, code = '') => settle(yes ? code : undefined),
    face: {
      name: 'org.bluez.Agent1',
      methods: {
        Release: {
          in: '',
          out: '',
          call: () => {
            released();
            return nothing();
          },
        },
        Cancel: { in: '', out: '', call: nothing },
        RequestPinCode: { in: 'o', out: 's', call: async ([id]) => [await ask(id, 'enter')] },
        RequestPasskey: {
          in: 'o',
          out: 'u',
          call: async ([id]) => {
            const code = await ask(id, 'enter');
            if (!/^\d{1,6}$/.test(code)) throw rejected();
            return [Number(code)];
          },
        },
        DisplayPinCode: { in: 'os', out: '', call: ([id, code]) => tell(id, text(code)) },
        DisplayPasskey: {
          in: 'ouq',
          out: '',
          call: ([id, code, typed]) => {
            // It comes again for each digit that is typed on the device.
            const shown = digits(code);
            if (number(typed) > 0 && waiting?.question.code === shown) return [];
            return tell(id, shown);
          },
        },
        RequestConfirmation: {
          in: 'ou',
          out: '',
          call: async ([id, code]) => {
            await ask(id, 'compare', digits(code));
            return [];
          },
        },
        RequestAuthorization: {
          in: 'o',
          out: '',
          call: async ([id]) => {
            await ask(id, 'allow');
            return [];
          },
        },
        AuthorizeService: {
          in: 'os',
          out: '',
          call: async ([id]) => {
            if (!trusted(text(id))) await ask(id, 'allow');
            return [];
          },
        },
      },
    },
  };
}
