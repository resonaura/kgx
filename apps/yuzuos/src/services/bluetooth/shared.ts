/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { Variant, type DBusConnection } from '@kgx/platform-desktop';
import type { Charge, DeviceCharge, DeviceSetting } from '@kgx/shell';
import { fields, plain, text, texts, type Service } from '../bus.js';
import type { HeadsetState } from './headset.js';
import type { Headsets } from './headsets.js';

/**
 * Headphones take one line, which the shell has. Other programs of the system, such as Settings,
 * see through it what they say and ask it to change them.
 */
export const HEADSETS = 'org.yuzuos.Headsets';
const PATH = '/org/yuzuos/Headsets';

const chargeOf = (value: unknown): Charge | undefined => {
  const { level, charging } = fields(value);
  return typeof level === 'number' && level >= 0 && level <= 100
    ? { level, ...(charging === true ? { charging } : {}) }
    : undefined;
};
function chargesOf(value: unknown): DeviceCharge {
  const found = fields(value);
  const whole = chargeOf(found.whole);
  const left = chargeOf(found.left);
  const right = chargeOf(found.right);
  const box = chargeOf(found.case);
  return {
    ...(whole ? { whole } : {}),
    ...(left ? { left } : {}),
    ...(right ? { right } : {}),
    ...(box ? { case: box } : {}),
  };
}
function settingOf(value: unknown): readonly DeviceSetting[] {
  const { id, kind, value: now, options, min, max } = fields(value);
  if (typeof id !== 'string') return [];
  if (kind === 'switch' && typeof now === 'boolean') return [{ id, kind, value: now }];
  if (kind === 'choice' && typeof now === 'string')
    return [{ id, kind, value: now, options: texts(options) }];
  if (
    kind === 'level' &&
    typeof now === 'number' &&
    typeof min === 'number' &&
    typeof max === 'number'
  )
    return [{ id, kind, value: now, min, max }];
  return [];
}

/** What came over the bus, each part of it checked. */
export function readStates(written: string): ReadonlyMap<string, HeadsetState> {
  let all: unknown;
  try {
    all = JSON.parse(written);
  } catch {
    return new Map();
  }
  return new Map(
    Object.entries(fields(all)).map(([id, value]) => {
      const { charge, settings, version } = fields(value);
      return [
        id,
        {
          ...(charge === undefined ? {} : { charge: chargesOf(charge) }),
          settings: Array.isArray(settings) ? settings.flatMap(settingOf) : [],
          ...(typeof version === 'string' ? { version } : {}),
        },
      ];
    }),
  );
}

/** Lets other programs of the person see and change the headphones. */
export async function offerHeadsets(
  bus: DBusConnection,
  headsets: Headsets,
  devices: () => readonly string[],
): Promise<() => void> {
  const states = (): string => {
    const known: Record<string, HeadsetState> = {};
    for (const id of devices()) {
      const state = headsets.stateOf(id);
      if (state) known[id] = state;
    }
    return JSON.stringify(known);
  };
  const unexport = bus.export(PATH, {
    name: HEADSETS,
    signals: { Changed: '' },
    methods: {
      States: { in: '', out: 's', call: () => [states()] },
      Change: {
        in: 'ssv',
        out: '',
        call: ([id, setting, value]) => {
          const next = plain(value);
          if (typeof next === 'string' || typeof next === 'number' || typeof next === 'boolean')
            headsets.change(text(id), text(setting), next);
          return [];
        },
      },
    },
  });
  if (!(await bus.requestName(HEADSETS))) {
    unexport();
    throw new Error('Another program has the headphones.');
  }
  const leave = headsets.subscribe(() => {
    if (!bus.closed)
      bus.emit({ path: PATH, interface: HEADSETS, member: 'Changed', signature: '', body: [] });
  });
  return () => {
    leave();
    unexport();
  };
}

const wrapped = (value: DeviceSetting['value']): Variant => {
  if (typeof value === 'boolean') return new Variant('b', value);
  return typeof value === 'number' ? new Variant('i', Math.round(value)) : new Variant('s', value);
};

/** The headphones that the shell speaks with. */
export async function borrowHeadsets(
  shell: Service,
  report: (message: string) => void,
): Promise<Headsets> {
  let states: ReadonlyMap<string, HeadsetState> = new Map();
  const listeners = new Set<() => void>();
  const read = async (): Promise<void> => {
    const [written] = await shell.call(PATH, `${HEADSETS}.States`);
    states = readStates(text(written));
    for (const listener of listeners) listener();
  };
  const leave = await shell.follow(read, report, [[HEADSETS, 'Changed']]);
  return {
    // The shell follows the devices itself.
    follow: () => undefined,
    stateOf: (id) => states.get(id),
    change: (id, setting, value) => {
      shell
        .call(PATH, `${HEADSETS}.Change`, 'ssv', [id, setting, wrapped(value)])
        .catch((error: unknown) => report(`Headphones: ${String(error)}`));
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    stop: () => {
      leave();
      listeners.clear();
    },
  };
}
