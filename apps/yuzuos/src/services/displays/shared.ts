/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  createValue,
  type Display,
  type DisplayChange,
  type DisplayMode,
  type DisplaysPort,
  type DisplaysState,
  type DisplayTurn,
} from '@kgx/desktop';
import type { DBusConnection } from '@kgx/platform-desktop';
import { fields, text, type Service } from '../bus.js';

/** The shell has the displays. Settings, a program of its own, sees and moves them through it. */
export const DISPLAYS = 'org.yuzuos.Displays';
const PATH = '/org/yuzuos/Displays';

const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);
const isTurn = (value: unknown): value is DisplayTurn =>
  value === 0 || value === 90 || value === 180 || value === 270;
const isScale = (value: unknown): value is number => isNumber(value) && value >= 0.5 && value <= 8;

function modeOf(value: unknown): DisplayMode | undefined {
  const { width, height, refresh } = fields(value);
  return isNumber(width) && isNumber(height) && isNumber(refresh) && width > 0 && height > 0
    ? { width, height, refresh }
    : undefined;
}

function displayOf(value: unknown): readonly Display[] {
  const { id, name, frame, scale, turn, mode, modes, scales } = fields(value);
  const { x, y, width, height } = fields(frame);
  if (typeof id !== 'string' || !isScale(scale)) return [];
  if (!isNumber(x) || !isNumber(y) || !isNumber(width) || !isNumber(height)) return [];
  if (width <= 0 || height <= 0) return [];
  const now = modeOf(mode);
  return [
    {
      id,
      ...(typeof name === 'string' ? { name } : {}),
      frame: { x, y, width, height },
      scale,
      ...(isTurn(turn) ? { turn } : {}),
      ...(now ? { mode: now } : {}),
      modes: Array.isArray(modes) ? modes.flatMap((each: unknown) => modeOf(each) ?? []) : [],
      scales: Array.isArray(scales) ? scales.filter(isScale) : [],
    },
  ];
}

const parsed = (written: string): unknown => {
  try {
    return JSON.parse(written);
  } catch {
    return undefined;
  }
};

/** What came over the bus, each part of it checked. */
export function readDisplays(written: string): readonly Display[] {
  const all = parsed(written);
  return Array.isArray(all) ? all.flatMap(displayOf) : [];
}

export function readChange(written: string): DisplayChange {
  const { scale, turn, mode } = fields(parsed(written));
  const now = modeOf(mode);
  return {
    ...(isScale(scale) ? { scale } : {}),
    ...(isTurn(turn) ? { turn } : {}),
    ...(now ? { mode: now } : {}),
  };
}

/** Lets other programs of the person see and arrange the displays. */
export async function offerDisplays(
  bus: DBusConnection,
  { state, subscribe, arrange, setMain, change }: DisplaysPort,
): Promise<() => void> {
  const unexport = bus.export(PATH, {
    name: DISPLAYS,
    signals: { Changed: '' },
    methods: {
      Displays: { in: '', out: 's', call: () => [JSON.stringify(state().displays)] },
      Arrange: {
        in: 's',
        out: '',
        call: ([displays]) => {
          arrange(readDisplays(text(displays)));
          return [];
        },
      },
      SetMain: {
        in: 's',
        out: '',
        call: ([id]) => {
          setMain(text(id));
          return [];
        },
      },
      Change: {
        in: 'ss',
        out: '',
        call: ([id, wanted]) => {
          change?.(text(id), readChange(text(wanted)));
          return [];
        },
      },
    },
  });
  if (!(await bus.requestName(DISPLAYS))) {
    unexport();
    throw new Error('Another program has the displays.');
  }
  const leave = subscribe(() => {
    if (!bus.closed)
      bus.emit({ path: PATH, interface: DISPLAYS, member: 'Changed', signature: '', body: [] });
  });
  return () => {
    leave();
    unexport();
  };
}

/** The displays that the shell has. */
export async function borrowDisplays(
  shell: Service,
  report: (message: string) => void,
): Promise<{ readonly port: DisplaysPort; readonly stop: () => void }> {
  const value = createValue<DisplaysState>({ displays: [] });
  const read = async (): Promise<void> => {
    const [written] = await shell.call(PATH, `${DISPLAYS}.Displays`);
    value.set(() => ({ displays: readDisplays(text(written)) }));
  };
  const ask = (member: string, ...body: readonly string[]): void => {
    shell
      .call(PATH, `${DISPLAYS}.${member}`, 's'.repeat(body.length), body)
      .catch((error: unknown) => report(`Displays: ${String(error)}`));
  };
  const stop = await shell.follow(read, report, [[DISPLAYS, 'Changed']]);
  return {
    port: {
      state: value.state,
      subscribe: value.subscribe,
      arrange: (displays) => ask('Arrange', JSON.stringify(displays)),
      setMain: (id) => ask('SetMain', id),
      change: (id, wanted) => ask('Change', id, JSON.stringify(wanted)),
    },
    stop,
  };
}
