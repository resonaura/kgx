/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { DisplayPort } from '../core/ports.js';
import type { Wishes } from '../core/wishes.js';
import type { ColorMatrix } from './colors.js';
import { nightNow, screenColors } from './sight.js';

/** A computer that slept, or that is in another time zone, is noticed at least this often. */
const LONGEST_MS = 10 * 60_000;
const SHORTEST_MS = 1000;

export interface SightSource {
  readonly wishes: () => Pick<Wishes, 'sight' | 'solar'>;
  readonly subscribe: (listener: () => void) => () => void;
}

/** Gives the screen its colours, and changes them when the night begins and ends. */
export function startSight(
  { wishes, subscribe }: SightSource,
  display: Pick<DisplayPort, 'setColors'>,
  now: () => Date = () => new Date(),
): () => void {
  const { setColors } = display;
  if (!setColors) return () => undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let from: Pick<Wishes, 'sight' | 'solar'> | undefined;
  let shown = 'null';
  const show = (colors: ColorMatrix | null): void => {
    const key = JSON.stringify(colors);
    if (key === shown) return;
    shown = key;
    setColors(colors);
  };
  const look = (): void => {
    clearTimeout(timer);
    from = wishes();
    const { sight, solar } = from;
    const { on, next } = nightNow(sight.night, solar, now());
    show(screenColors(sight, on));
    if (sight.night.mode === 'off' && !sight.night.byHand) return;
    const wait = next.getTime() - now().getTime() + 100;
    timer = setTimeout(look, Math.max(SHORTEST_MS, Math.min(LONGEST_MS, wait)));
  };
  const leave = subscribe(() => {
    const { sight, solar } = wishes();
    if (sight !== from?.sight || solar !== from.solar) look();
  });
  look();
  return () => {
    leave();
    clearTimeout(timer);
    show(null);
  };
}
