/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { homedir } from 'node:os';
import {
  createValue,
  STANDARD_ENTRIES,
  standardBytes,
  type ColorPort,
  type ColorState,
  type ProfileEntry,
} from '@kgx/desktop';
import { Service, systemBus } from '../bus.js';
import { assignTo, COLORD, devicesOf, type Known } from './colord.js';
import {
  addProfile,
  entryOf,
  ownFolder,
  profileFolders,
  profilesIn,
  readProfile,
  removeProfile,
  sumOf,
  writeWhole,
  type ProfileFolder,
} from './files.js';

const MISSING = 'This profile is not there any more.';
const SERVICE = 'This computer has no service for colors.';

export interface ColorsHome {
  readonly folders: readonly ProfileFolder[];
  /** Where new profiles go. */
  readonly own: string;
  readonly service: () => Promise<Pick<Service, 'call' | 'properties'>>;
  readonly report: (error: unknown) => void;
}

/** The profiles in the folders of the computer, and the devices that colord knows. */
export function openColors({ folders, own, service, report }: ColorsHome): ColorPort {
  const value = createValue<ColorState>({ profiles: STANDARD_ENTRIES, devices: [], reading: true });
  let devices: readonly Known[] = [];
  let bus: ReturnType<ColorsHome['service']> | undefined;
  const called = (): ReturnType<ColorsHome['service']> => {
    bus ??= service().catch((error: unknown) => {
      bus = undefined;
      throw new Error(SERVICE, { cause: error });
    });
    return bus;
  };
  const refresh = async (): Promise<void> => {
    const found = await profilesIn(folders);
    try {
      devices = await devicesOf(await called());
    } catch (error) {
      // Profiles can be looked at without the service; only devices cannot.
      report(error);
      devices = [];
    }
    const known = new Set(found.map(({ id }) => id));
    // A display counts its own profile into a folder that is nobody's.
    const others: ProfileEntry[] = [];
    for (const { profiles } of devices)
      for (const file of profiles.keys()) {
        if (known.has(file)) continue;
        known.add(file);
        const entry = await entryOf(file, 'other');
        if (entry) others.push(entry);
      }
    value.set(() => ({
      profiles: [...STANDARD_ENTRIES, ...found, ...others],
      devices: devices.map(({ id, name, kind, model, factory, current }) => ({
        id,
        name,
        kind,
        ...(model === undefined ? {} : { model }),
        factory,
        current,
      })),
      reading: false,
    }));
  };
  const entry = (id: string): ProfileEntry => {
    const found = value.state().profiles.find((one) => one.id === id);
    if (!found) throw new Error(MISSING);
    return found;
  };
  /** Only what is the person's may be changed, whatever is asked for. */
  const ownPath = (id: string): string => {
    const { path, locked } = entry(id);
    if (locked || path === undefined) throw new Error('This profile belongs to the system.');
    return path;
  };
  return {
    state: value.state,
    subscribe: value.subscribe,
    refresh,
    read: async (id) => {
      const made = standardBytes(id);
      if (made) return made;
      const { path } = entry(id);
      if (path === undefined) throw new Error(MISSING);
      return readProfile(path);
    },
    save: async (id, bytes) => writeWhole(ownPath(id), bytes),
    add: async (name, bytes) => {
      const path = await addProfile(own, name, bytes);
      await refresh();
      return path;
    },
    remove: async (id) => {
      await removeProfile(ownPath(id));
      await refresh();
    },
    assign: async (id, profile) => {
      const device = devices.find((one) => one.id === id);
      if (!device) throw new Error('This device is not there any more.');
      const wanted = profile ?? device.factory;
      if (wanted === null) throw new Error('This device came without a profile.');
      let { path } = entry(wanted);
      const bytes = path === undefined ? standardBytes(wanted) : await readProfile(path);
      if (!bytes) throw new Error(MISSING);
      // The service reads files, so a profile that is only made here becomes one.
      path ??= await addProfile(own, entry(wanted).name, bytes);
      await assignTo(await called(), device, path, sumOf(bytes));
      await refresh();
    },
  };
}

export function startColors(report: (error: unknown) => void): ColorPort {
  const home = homedir();
  return openColors({
    folders: profileFolders(process.env, home),
    own: ownFolder(process.env, home),
    report,
    service: async () => {
      if (process.platform !== 'linux') throw new Error(SERVICE);
      return new Service(await systemBus(), COLORD);
    },
  });
}
