/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  createValue,
  moveDisplay,
  type Display,
  type DisplayMode,
  type DisplaysPort,
  type DisplaysState,
  type DisplayTurn,
  type StorePort,
} from '@kgx/desktop';
import { fields, number, text } from '../bus.js';
import type { DisplaysBackend, OutputApply } from './native.js';
import type { Sway, SwayOutput } from './sway.js';

/** Exact `5/3` (`166.67%`, `200/120` in `wp-fractional-scale-v1`) Retina fractional scale. */
export const RETINA_SCALE = 5 / 3;
const SCALES = [1, 1.25, 1.5, RETINA_SCALE, 1.75, 2, 2.5, 3];
/** Less room than this leaves no place for the windows of the system. */
const NARROWEST = 640;

/** What the person has chosen for a display, wherever it is plugged in. */
interface Kept {
  readonly x: number;
  readonly y: number;
  readonly scale: number;
  readonly transform: string;
  readonly mode?: DisplayMode;
}
interface Choices {
  readonly main?: string;
  readonly displays: Readonly<Record<string, Kept>>;
}

const TRANSFORM = /^(?:normal|(?:flipped-)?(?:90|180|270)|flipped)$/;
const isMode = ({ width, height, refresh }: DisplayMode): boolean =>
  [width, height].every((side) => Number.isInteger(side) && side > 0 && side <= 32768) &&
  refresh >= 0;

function readChoices(written: string | null): Choices {
  let all: unknown;
  try {
    all = JSON.parse(written ?? '{}');
  } catch {
    all = {};
  }
  const { main, displays } = fields(all);
  const kept = Object.entries(fields(displays)).flatMap(([identity, value]) => {
    const { x, y, scale, transform, mode } = fields(value);
    const place = { x: Math.round(number(x)), y: Math.round(number(y)) };
    const size = number(scale);
    if (!(size >= 0.5 && size <= 8) || !TRANSFORM.test(text(transform))) return [];
    const { width, height, refresh } = fields(mode);
    const wanted = { width: number(width), height: number(height), refresh: number(refresh) };
    const one: Kept = {
      ...place,
      scale: size,
      transform: text(transform),
      ...(isMode(wanted) ? { mode: wanted } : {}),
    };
    return [[identity, one] as const];
  });
  return {
    ...(typeof main === 'string' ? { main } : {}),
    displays: Object.fromEntries(kept),
  };
}

const turnOf = (transform: string): DisplayTurn => {
  const degrees = Number(/\d+$/.exec(transform)?.[0] ?? 0);
  return degrees === 90 || degrees === 180 || degrees === 270 ? degrees : 0;
};
/** A picture that is mirrored stays so when it is turned. */
function turned(transform: string, turn: DisplayTurn): string {
  if (transform.startsWith('flipped')) return turn === 0 ? 'flipped' : `flipped-${turn}`;
  return turn === 0 ? 'normal' : String(turn);
}

const roomOf = (mode: DisplayMode, scale: number, turn: DisplayTurn) => {
  const [across, down] =
    turn === 90 || turn === 270 ? [mode.height, mode.width] : [mode.width, mode.height];
  return { width: Math.round(across / scale), height: Math.round(down / scale) };
};

const commandOf = (name: string, { x, y, scale, transform, mode }: Kept): string => {
  const size = mode
    ? ` mode ${mode.width}x${mode.height}@${(mode.refresh / 1000).toFixed(3)}Hz`
    : '';
  return `output ${name}${size} scale ${scale} transform ${transform} position ${x} ${y}`;
};

export interface HostDisplays {
  readonly port: DisplaysPort;
  readonly stop: () => void;
}

export interface OpenHostDisplaysOptions {
  /** `changed` is to be called when the displays change (Sway fallback). */
  readonly sway?: (changed: () => void) => Promise<Sway>;
  /** Native DRM or custom backend alternative to Sway. */
  readonly backend?: (changed: () => void) => Promise<DisplaysBackend>;
  readonly store: StorePort;
  readonly report: (message: string) => void;
}

function swayBackend(sway: Sway): DisplaysBackend {
  return {
    outputs: sway.outputs,
    apply: async (updates: readonly OutputApply[]) => {
      if (updates.length === 0) return;
      await sway.run(updates.map((u) => commandOf(u.name, u)).join('; '));
    },
    close: sway.close,
  };
}

/** The displays of the computer, via native DRM compositor or Sway fallback. */
export async function openHostDisplays({
  sway: openSwayHost,
  backend: openBackend,
  store,
  report,
}: OpenHostDisplaysOptions): Promise<HostDisplays> {
  const openHost =
    openBackend ??
    (openSwayHost
      ? async (changed: () => void) => swayBackend(await openSwayHost(changed))
      : undefined);
  if (!openHost) throw new Error('openHostDisplays requires either backend or sway.');
  let choices = readChoices(store.load());
  let outputs: readonly SwayOutput[] = [];
  /** Those that got their choices. The host may refuse them, and is then not asked again. */
  let dressed = new Set<string>();
  const value = createValue<DisplaysState>({ displays: [] });

  const keptOf = ({ x, y, scale, transform, mode }: SwayOutput): Kept => ({
    x,
    y,
    scale,
    transform,
    ...(mode ? { mode } : {}),
  });
  const mainOf = (): SwayOutput | undefined =>
    outputs.find(({ identity }) => identity === choices.main) ??
    outputs.find(({ name }) => /^(?:eDP|LVDS|DSI)-/.test(name)) ??
    outputs.toSorted((a, b) => a.x - b.x || a.y - b.y)[0];
  const displayOf = (output: SwayOutput, corner: SwayOutput): Display => {
    const { name, title, x, y, width, height, scale, transform, mode, modes } = output;
    const turn = turnOf(transform);
    const scales = mode
      ? SCALES.filter((each) => each === 1 || roomOf(mode, each, turn).width >= NARROWEST)
      : [];
    const mergedScales = scales.some((each) => Math.abs(each - scale) < 1e-3)
      ? scales.map((each) => (Math.abs(each - scale) < 1e-3 ? scale : each))
      : [...scales, scale];
    return {
      id: name,
      ...(title === '' ? {} : { name: title }),
      frame: { x: x - corner.x, y: y - corner.y, width, height },
      scale,
      turn,
      ...(mode ? { mode } : {}),
      modes,
      scales: mergedScales.toSorted((a, b) => a - b),
    };
  };
  const publish = (): void => {
    const main = mainOf();
    const displays = main
      ? [main, ...outputs.filter((output) => output !== main)].map((each) => displayOf(each, main))
      : [];
    const now = value.state();
    if (JSON.stringify(now.displays) !== JSON.stringify(displays)) value.set(() => ({ displays }));
  };

  /** What was chosen for a display that has just come. */
  const dress = async (): Promise<void> => {
    const come = outputs.filter(({ name }) => !dressed.has(name));
    dressed = new Set(outputs.map(({ name }) => name));
    const updates: OutputApply[] = come.flatMap((output) => {
      const kept = choices.displays[output.identity];
      return kept && JSON.stringify(kept) !== JSON.stringify(keptOf(output))
        ? [{ name: output.name, ...kept }]
        : [];
    });
    if (updates.length === 0) return;
    await host.apply(updates).catch((error: unknown) => report(String(error)));
    outputs = await host.outputs();
  };
  const read = async (): Promise<void> => {
    outputs = await host.outputs();
    await dress();
    publish();
  };
  // One after the other: each step counts with what the one before it has left.
  let last = Promise.resolve();
  let stopped = false;
  const then = (step: () => Promise<void>): Promise<void> => {
    last = last
      .then(async () => (stopped ? undefined : step()))
      .catch((error: unknown) => {
        if (!stopped) report(String(error));
      });
    return last;
  };

  const keep = (next: Choices): void => {
    choices = next;
    store.save(JSON.stringify(choices));
  };
  const apply = (displays: readonly Display[]): Promise<void> =>
    then(async () => {
      // X11 knows no place before zero.
      const left = Math.min(...displays.map(({ frame }) => frame.x));
      const top = Math.min(...displays.map(({ frame }) => frame.y));
      const wanted = displays.flatMap((display) => {
        const output = outputs.find(({ name }) => name === display.id);
        if (!output) return [];
        const { frame, scale, turn = 0, mode = output.mode } = display;
        const kept: Kept = {
          x: Math.round(frame.x - left),
          y: Math.round(frame.y - top),
          scale,
          transform: turned(output.transform, turn),
          ...(mode ? { mode } : {}),
        };
        return [{ output, kept }];
      });
      if (wanted.length === 0) return;
      try {
        await host.apply(wanted.map(({ output, kept }) => ({ name: output.name, ...kept })));
        const chosen = wanted.map(({ output, kept }) => [output.identity, kept] as const);
        keep({ ...choices, displays: { ...choices.displays, ...Object.fromEntries(chosen) } });
      } finally {
        outputs = await host.outputs();
        publish();
      }
    });

  const host = await openHost(() => void then(read));
  await then(read);
  return {
    port: {
      state: value.state,
      subscribe: value.subscribe,
      arrange: (displays) => void apply(displays),
      setMain: (id) => {
        const main = outputs.find(({ name }) => name === id)?.identity;
        if (main === undefined) return;
        keep({ ...choices, main });
        publish();
      },
      change: (id, change) => {
        const { displays } = value.state();
        const old = displays.find((display) => display.id === id);
        if (!old) return;
        const { mode, scale, turn = 0 } = { ...old, ...change };
        const room = mode ? roomOf(mode, scale, turn) : old.frame;
        const next: Display = {
          ...old,
          ...change,
          frame: { ...old.frame, width: room.width, height: room.height },
        };
        const all = displays.map((display) => (display === old ? next : display));
        // Another size may leave a gap to its neighbours, or cover them.
        void apply(moveDisplay(all, id, next.frame));
      },
    },
    stop: () => {
      stopped = true;
      host.close();
    },
  };
}
