/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { DisplaysPort, StorePort } from '../core/ports.js';
import { createValue } from '../core/value.js';
import {
  around,
  makeMain,
  moveDisplay,
  type Display,
  type DisplaysState,
  type Point,
} from '../displays/arrange.js';
import type { ScreenLayout } from '../system/edge.js';

const GAP = 8;

/** The places from the last visit: only what is an id with a place in order. */
function readPlaces(text: string | null): readonly (readonly [string, Point])[] {
  if (text === null) return [];
  let saved: unknown;
  try {
    saved = JSON.parse(text);
  } catch {
    return [];
  }
  if (!Array.isArray(saved)) return [];
  return saved.flatMap((one: unknown) => {
    if (typeof one !== 'object' || one === null) return [];
    const { id, x, y } = one as Readonly<Record<string, unknown>>;
    return typeof id === 'string' && Number.isFinite(x) && Number.isFinite(y)
      ? [[id, { x: Number(x), y: Number(y) }] as const]
      : [];
  });
}

export interface PageDisplays {
  readonly port: DisplaysPort;
  /** Where each display is in a page of this size. They all fit, with a gap between them. */
  readonly layout: (width: number, height: number) => readonly ScreenLayout[];
}

/** Several displays that share one page, and really stand as they are arranged. */
export function createPageDisplays(first: readonly Display[], store?: StorePort): PageDisplays {
  const places = readPlaces(store?.load() ?? null).filter(([id]) =>
    first.some((display) => display.id === id),
  );
  let displays = first;
  const [main] = places;
  if (main && places.length === first.length) {
    displays = makeMain(displays, main[0]);
    for (const [id, place] of places.slice(1)) displays = moveDisplay(displays, id, place);
  }
  const value = createValue<DisplaysState>({ displays });
  const set = (next: readonly Display[]): void => {
    value.set(() => ({ displays: next }));
    if (!virtual)
      store?.save(JSON.stringify(next.map(({ id, frame: { x, y } }) => ({ id, x, y }))));
  };
  let virtual: string | undefined;
  let previous: readonly Display[] = [];
  return {
    port: {
      virtual: (device) => {
        if (virtual) {
          virtual = undefined;
          set(previous);
        }
        if (!device) return;
        previous = value.state().displays;
        virtual = 'wireless:' + device.id;
        const { x, width } = around(previous);
        const mode = { width: 1920, height: 1080, refresh: 60000 };
        set([
          ...previous,
          {
            id: virtual,
            name: device.name,
            frame: { x: x + width, y: 0, width: 1280, height: 720 },
            scale: 1.5,
            mode,
            scales: [1, 1.5, 2],
            modes: [
              mode,
              { ...mode, refresh: 30000 },
              { width: 1280, height: 720, refresh: 60000 },
            ],
          },
        ]);
      },
      change: (id, change) => {
        if (!virtual || id !== virtual) return;
        const next = value.state().displays.map((d) => {
          if (d.id !== id || !d.mode) return d;
          const mode = change.mode ?? d.mode,
            turn = change.turn ?? d.turn ?? 0,
            scale = change.scale ?? d.scale;
          const [width, height] =
            turn % 180 ? [mode.height, mode.width] : [mode.width, mode.height];
          return {
            ...d,
            mode,
            turn,
            scale,
            frame: {
              ...d.frame,
              width: Math.round(width / scale),
              height: Math.round(height / scale),
            },
          };
        });
        const changed = next.find((d) => d.id === id);
        if (changed) set(moveDisplay(next, id, changed.frame));
      },
      ...value,
      arrange: (next) => {
        if (
          next.length === value.state().displays.length &&
          next.every((d) => value.state().displays.some((old) => old.id === d.id))
        )
          set(next);
      },
      setMain: (id) => set(makeMain(value.state().displays, id)),
    },
    layout: (width, height) => {
      const now = value.state().displays;
      const all = around(now);
      const unit = Math.min(width / all.width, height / all.height);
      const edge = (at: number, from: number, size: number, low: boolean): number => {
        const place = (at - from) * unit;
        // Only an edge that has a neighbour gives way to the gap.
        if (at === from || at === from + size) return Math.round(place);
        return Math.round(place + (low ? GAP / 2 : -GAP / 2));
      };
      return now.map(({ id, name, frame, scale }) => {
        const x = edge(frame.x, all.x, all.width, true);
        const y = edge(frame.y, all.y, all.height, true);
        return {
          id,
          ...(name === undefined ? {} : { name }),
          frame: {
            x,
            y,
            width: edge(frame.x + frame.width, all.x, all.width, false) - x,
            height: edge(frame.y + frame.height, all.y, all.height, false) - y,
          },
          scale,
        };
      });
    },
  };
}
