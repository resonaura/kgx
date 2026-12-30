/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { BatteryState } from '@kgx/shell';
import type { BatteryPoint, BatteryPort } from '../core/ports.js';
import type { Value } from '../core/value.js';

export const NO_BATTERY: BatteryState = {
  available: false,
  level: 0,
  charging: false,
  plugged: false,
};
const EVENTS = ['levelchange', 'chargingchange', 'chargingtimechange', 'dischargingtimechange'];

/** What Chrome and its relatives tell of the battery of the computer. The others tell nothing. */
interface PageBattery extends EventTarget {
  readonly level: number;
  readonly charging: boolean;
  readonly chargingTime: number;
  readonly dischargingTime: number;
}

const isBattery = (value: unknown): value is PageBattery =>
  value instanceof EventTarget &&
  typeof Reflect.get(value, 'level') === 'number' &&
  typeof Reflect.get(value, 'charging') === 'boolean';

export function batteryOfPage(battery: PageBattery): BatteryState {
  const { level, charging, chargingTime, dischargingTime } = battery;
  // A computer without a battery is said to be full, and to be charged in no time at all.
  if (charging && level === 1 && chargingTime === 0 && dischargingTime === Infinity)
    return { available: true, level: 100, charging: false, plugged: true };
  const seconds = charging ? chargingTime : dischargingTime;
  return {
    available: true,
    level: Math.round(level * 100),
    charging,
    plugged: charging,
    ...(Number.isFinite(seconds) && seconds > 0 ? { minutes: Math.round(seconds / 60) } : {}),
  };
}

/** The battery of the computer that the page is on. Without one that is told, there is none. */
export function followBattery(
  into: Pick<Value<BatteryState>, 'set'>,
  navigator: unknown = globalThis.navigator,
): () => void {
  into.set(() => NO_BATTERY);
  const ask: unknown =
    typeof navigator === 'object' && navigator !== null
      ? Reflect.get(navigator, 'getBattery')
      : undefined;
  if (typeof ask !== 'function') return () => undefined;
  let stopped = false;
  let leave = (): void => undefined;
  Promise.resolve(Reflect.apply(ask, navigator, [])).then(
    (found: unknown) => {
      if (stopped || !isBattery(found)) return;
      const look = (): void => into.set(() => batteryOfPage(found));
      for (const event of EVENTS) found.addEventListener(event, look);
      leave = () => {
        for (const event of EVENTS) found.removeEventListener(event, look);
      };
      look();
    },
    // The page may not ask, so it shows no battery.
    () => undefined,
  );
  return () => {
    stopped = true;
    leave();
  };
}

/** More points than this are of no use to a graph. */
const POINTS = 2000;

/** Notes how full the battery is from now on: a page is not told what was before it. */
export function noteBattery({
  state,
  subscribe,
}: Pick<Value<BatteryState>, 'state' | 'subscribe'>): NonNullable<BatteryPort['history']> {
  const points: BatteryPoint[] = [];
  const note = (): void => {
    const { available, level, charging } = state();
    const last = points.at(-1);
    if (!available || (last?.level === level && last.charging === charging)) return;
    points.push({ at: Date.now(), level, charging });
    if (points.length > POINTS) points.shift();
  };
  note();
  subscribe(note);
  return async (seconds) => {
    const from = Date.now() - seconds * 1000;
    // What held when the time begins was measured before it.
    const first = points.findLastIndex(({ at }) => at <= from);
    return points.slice(Math.max(0, first));
  };
}
