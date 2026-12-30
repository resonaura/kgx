/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createValue, type BatteryPort } from '@kgx/desktop';
import type { BatteryState } from '@kgx/shell';
import { Variant } from '@kgx/platform-desktop';
import { number, text, type Properties, type Service } from './bus.js';

const DEVICE = '/org/freedesktop/UPower/devices/DisplayDevice';
const PROFILES = 'org.freedesktop.UPower.PowerProfiles';
const PROFILES_PATH = '/org/freedesktop/UPower/PowerProfiles';
const SAVER = 'power-saver';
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

/** The battery by UPower, and its saver by the service for power profiles where there is one. */
export async function openBattery(
  upower: Service,
  profiles: Service | undefined,
  report: (message: string) => void,
): Promise<{ readonly port: BatteryPort; readonly stop: () => void }> {
  const state = createValue(batteryOf({}, undefined));
  const read = async (): Promise<void> => {
    const device = await upower.properties(DEVICE, 'org.freedesktop.UPower.Device');
    const profile = profiles && (await profiles.properties(PROFILES_PATH, PROFILES));
    const next = batteryOf(device, profile && text(profile.ActiveProfile));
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
      setLowPower: (on) =>
        void profiles
          ?.set(PROFILES_PATH, PROFILES, 'ActiveProfile', new Variant('s', on ? SAVER : 'balanced'))
          .catch((error: unknown) => report(`Low Power: ${String(error)}`)),
    },
  };
}
