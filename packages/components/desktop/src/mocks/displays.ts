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
    store?.save(JSON.stringify(next.map(({ id, frame: { x, y } }) => ({ id, x, y }))));
  };
  return {
    port: {
      ...value,
      arrange: set,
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
