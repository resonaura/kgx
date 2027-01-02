/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createValue, type BatteryPoint, type BatteryPort } from '@kgx/desktop';
import type { BatteryState } from '@kgx/shell';
import { Variant } from '@kgx/platform-desktop';
import { fields, number, text, texts, type Properties, type Service } from './bus.js';

const ROOT = '/org/freedesktop/UPower';
const DEVICE = `${ROOT}/devices/DisplayDevice`;
const FACE = 'org.freedesktop.UPower.Device';
const PROFILES = 'org.freedesktop.UPower.PowerProfiles';
const PROFILES_PATH = '/org/freedesktop/UPower/PowerProfiles';
const SAVER = 'power-saver';
const BALANCED = 'balanced';
const PERFORMANCE = 'performance';

function hasPerformanceProfile(profile: Properties | undefined): boolean {
  const list = profile?.Profiles;
  if (!Array.isArray(list)) return false;
  return list.some((entry) => text(fields(entry).Profile) === PERFORMANCE);
}
/** `State` of a device. */
const CHARGING = 1;
const FULL = 4;

function timeLeft(seconds: number, end: string): string | undefined {
  if (seconds <= 0) return undefined;
  const minutes = Math.round(seconds / 60);
  const [hours, rest] = [Math.floor(minutes / 60), minutes % 60];
  return `${hours > 0 ? `${hours} h ` : ''}${rest} min ${end}`;
}

export function batteryOf(device: Properties, profile: string | undefined): BatteryState {
  const kind = number(device.State);
  const charging = kind === CHARGING;
  const detail = charging
    ? timeLeft(number(device.TimeToFull), 'until full')
    : timeLeft(number(device.TimeToEmpty), 'left');
  const health =
    typeof device.Capacity === 'number' && device.Capacity > 0
      ? Math.round(device.Capacity)
      : undefined;
  const cycles =
    typeof device.ChargeCycles === 'number' && device.ChargeCycles >= 0
      ? Math.round(device.ChargeCycles)
      : undefined;
  const watts =
    typeof device.EnergyRate === 'number' && device.EnergyRate > 0 ? device.EnergyRate : undefined;
  const condition =
    health !== undefined ? (health >= 80 ? 'Normal' : 'Service Recommended') : undefined;
  return {
    available: device.IsPresent === true,
    level: Math.round(number(device.Percentage)),
    charging,
    plugged: charging || kind === FULL,
    ...(profile === undefined ? {} : { lowPower: profile === SAVER }),
    ...(detail === undefined ? {} : { detail }),
    ...(condition === undefined ? {} : { condition }),
    ...(health === undefined ? {} : { health }),
    ...(cycles === undefined ? {} : { cycles }),
    ...(watts === undefined ? {} : { watts }),
  };
}

/** `Type` of a device. */
const [MAINS, BATTERY] = [1, 2];
/** The battery that stands for all has not all that is known of the real ones. */
const OWN = ['Capacity', 'ChargeCycles', 'EnergyRate'];
/** As many points of a history as a graph can show. */
const POINTS = 300;

interface Parts {
  /** The first of the batteries that the computer runs on. */
  readonly battery?: { readonly path: string; readonly device: Properties };
  readonly onMains?: boolean;
}

/** The real devices behind the one that stands for all. */
async function partsOf(upower: Service): Promise<Parts> {
  const [paths] = await upower.call(ROOT, 'org.freedesktop.UPower.EnumerateDevices');
  const all = await Promise.all(
    texts(paths).map(async (path) => ({ path, device: await upower.properties(path, FACE) })),
  );
  const battery = all.find(
    ({ device }) => number(device.Type) === BATTERY && device.PowerSupply === true,
  );
  const mains = all.filter(({ device }) => number(device.Type) === MAINS);
  return {
    ...(battery ? { battery } : {}),
    ...(mains.length > 0 ? { onMains: mains.some(({ device }) => device.Online === true) } : {}),
  };
}

/** The history of a device: `(time, value, state)`, the newest first. */
export function pointsOf(rows: unknown): readonly BatteryPoint[] {
  if (!Array.isArray(rows)) return [];
  return rows
    .flatMap((row: unknown): readonly BatteryPoint[] => {
      if (!Array.isArray(row)) return [];
      const [at, level, state] = row.map(number);
      if (!at || level === undefined) return [];
      return [{ at: at * 1000, level: state === 0 ? null : level, charging: state === CHARGING }];
    })
    .toSorted((a, b) => a.at - b.at);
}

/** The battery by UPower, and its saver by the service for power profiles where there is one. */
export async function openBattery(
  upower: Service,
  profiles: Service | undefined,
  report: (message: string) => void,
): Promise<{ readonly port: BatteryPort; readonly stop: () => void }> {
  const state = createValue(batteryOf({}, undefined));
  let real: string | undefined;
  let normalProfile = BALANCED;
  let promoted = false;
  const read = async (): Promise<void> => {
    const [shown, { battery, onMains }] = await Promise.all([
      upower.properties(DEVICE, FACE),
      partsOf(upower),
    ]);
    real = battery?.path;
    const fallbackReal = shown.IsPresent !== true && battery?.device.IsPresent === true;
    const mergeKeys = fallbackReal
      ? ['IsPresent', 'Percentage', 'State', 'TimeToEmpty', 'TimeToFull', ...OWN]
      : OWN;
    const more = mergeKeys.flatMap((key) => {
      const value = battery?.device[key];
      if (value === undefined) return [];
      return !fallbackReal && number(shown[key]) > 0 ? [] : [[key, value]];
    });
    const device: Properties = { ...shown, ...Object.fromEntries(more) };
    const profile = profiles && (await profiles.properties(PROFILES_PATH, PROFILES));
    if (hasPerformanceProfile(profile)) normalProfile = PERFORMANCE;
    const active = profile && text(profile.ActiveProfile);
    if (!promoted && profiles && normalProfile === PERFORMANCE && active === BALANCED) {
      promoted = true;
      void profiles
        .set(PROFILES_PATH, PROFILES, 'ActiveProfile', new Variant('s', PERFORMANCE))
        .catch((error: unknown) => report(`Performance profile: ${String(error)}`));
    }
    const known = batteryOf(device, active);
    const next = onMains === undefined ? known : { ...known, plugged: onMains || known.charging };
    state.set(() => next);
  };
  const stops = [await upower.follow(read, report)];
  if (profiles) stops.push(await profiles.follow(read, report));
  return {
    stop: () => {
      for (const stop of stops) stop();
    },
    port: {
      state: state.state,
      subscribe: state.subscribe,
      history: async (seconds) => {
        if (real === undefined) return [];
        const asked = ['charge', seconds, POINTS];
        const [rows] = await upower.call(real, `${FACE}.GetHistory`, 'suu', asked);
        return pointsOf(rows);
      },
      setLowPower: (on) =>
        void profiles
          ?.set(
            PROFILES_PATH,
            PROFILES,
            'ActiveProfile',
            new Variant('s', on ? SAVER : normalProfile),
          )
          .catch((error: unknown) => report(`Low Power: ${String(error)}`)),
    },
  };
}
