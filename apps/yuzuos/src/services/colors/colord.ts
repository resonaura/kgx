/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { ColorDevice, ColorDeviceKind } from '@kgx/desktop';
import { DEVICE_KINDS } from '@kgx/desktop';
import { fields, text, texts, type Properties, type Service } from '../bus.js';

export const COLORD = 'org.freedesktop.ColorManager';
const ROOT = '/org/freedesktop/ColorManager';
const DEVICE = `${COLORD}.Device`;
const PROFILE = `${COLORD}.Profile`;
/** A profile that came with a device, or was counted from what the device says of itself. */
const FACTORY = new Set(['edid', 'standard']);

const isKind = (value: string): value is ColorDeviceKind =>
  DEVICE_KINDS.some((kind) => kind === value);

export interface Known extends ColorDevice {
  readonly at: string;
  /** Its profiles, by the files that they are in. */
  readonly profiles: ReadonlyMap<string, string>;
}

type Bus = Pick<Service, 'call' | 'properties'>;

/** The devices that the colour service knows, each with its profiles; the first one is used. */
export async function devicesOf(service: Bus): Promise<readonly Known[]> {
  const [paths] = await service.call(ROOT, `${COLORD}.GetDevices`);
  const profiles = new Map<string, Properties>();
  const profileAt = async (path: string): Promise<Properties> => {
    const had = profiles.get(path);
    if (had) return had;
    const found = await service.properties(path, PROFILE);
    profiles.set(path, found);
    return found;
  };
  const found: Known[] = [];
  for (const at of texts(paths)) {
    const device = await service.properties(at, DEVICE);
    const kind = text(device.Kind);
    if (!isKind(kind)) continue;
    const own = new Map<string, string>();
    let factory: string | null = null;
    for (const path of texts(device.Profiles)) {
      const profile = await profileAt(path);
      const file = text(profile.Filename);
      if (!file) continue;
      own.set(file, path);
      if (FACTORY.has(text(fields(profile.Metadata).DATA_source))) factory = file;
    }
    const [current = null] = own.keys();
    const maker = [text(device.Vendor), text(device.Model)].filter(Boolean).join(' ');
    found.push({
      at,
      id: text(device.DeviceId) || at,
      name: text(device.Model) || text(device.DeviceId) || at,
      kind,
      ...(maker ? { model: maker } : {}),
      factory,
      current,
      profiles: own,
    });
  }
  return found;
}

/** Gives a device a profile, which the service may not have heard of yet. */
export async function assignTo(
  service: Bus,
  device: Known,
  file: string,
  sum: string,
): Promise<void> {
  let profile = device.profiles.get(file);
  if (profile === undefined) {
    const [known] = await service
      .call(ROOT, `${COLORD}.FindProfileByFilename`, 's', [file])
      .catch(() =>
        // It is not in a folder that the service looks into.
        service.call(ROOT, `${COLORD}.CreateProfile`, 'ssa{ss}', [
          `icc-${sum}`,
          'temp',
          new Map([['Filename', file]]),
        ]),
      );
    profile = text(known);
    if (!profile) throw new Error('This profile is not there any more.');
    await service.call(device.at, `${DEVICE}.AddProfile`, 'so', ['hard', profile]);
  }
  await service.call(device.at, `${DEVICE}.MakeProfileDefault`, 'o', [profile]);
}
