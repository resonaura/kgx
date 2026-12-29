/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { homedir } from 'node:os';
import { join } from 'node:path';
import { createValue, type StoragePort, type StorageState } from '@kgx/desktop';
import type { OwnPlaces } from '@kgx/yuzu-files';
import { Service, systemBus } from '../bus.js';
import { readKernel } from './kernel.js';
import { openStorage } from './manager.js';
import { FACE } from './topology.js';
import { usageOf } from './usage.js';

const NONE = 'This computer has no service for disks.';

/** The disks for a program that begins now: it is there at once, and fills when the service answers. */
export function startStorage(
  places: OwnPlaces & { readonly home: string },
  report: (error: unknown) => void,
): { readonly port: StoragePort; readonly stop: () => void } {
  const { state, subscribe, set } = createValue<StorageState>({ disks: [], reading: true });
  let over = false;
  let stop = (): void => undefined;
  const trash = join(process.env.XDG_DATA_HOME || join(homedir(), '.local/share'), 'Trash');
  const begin = async (): Promise<StoragePort> => {
    if (process.platform !== 'linux') throw new Error(NONE);
    const bus = await systemBus();
    // The service starts when it is called, so nobody has to own its name yet.
    const opened = await openStorage({
      service: new Service(bus, FACE),
      report,
      kernel: () => readKernel(undefined, places.home),
      usage: (volume, signal) => usageOf(volume, { ...places, trash }, signal),
    }).catch((error: unknown) => {
      bus.close();
      throw new Error(NONE, { cause: error });
    });
    const unfollow = opened.port.subscribe(() => set(opened.port.state));
    set(opened.port.state);
    stop = () => {
      unfollow();
      opened.stop();
      bus.close();
    };
    if (over) stop();
    return opened.port;
  };
  const ready = begin();
  ready.catch((error: unknown) => {
    report(error);
    set(() => ({ disks: [], reading: false, trouble: NONE }));
  });
  const need = async <T>(work: Promise<T> | undefined): Promise<T> => {
    if (work === undefined) throw new Error(NONE);
    return work;
  };
  return {
    port: {
      state,
      subscribe,
      refresh: async () => (await ready).refresh(),
      mount: async (id, password) => (await ready).mount(id, password),
      unmount: async (id) => (await ready).unmount(id),
      eject: async (id) => (await ready).eject(id),
      check: async (id, watch) => (await ready).check(id, watch),
      erase: async (id, wish, watch) => need((await ready).erase?.(id, wish, watch)),
      partition: async (id, parts, watch) => need((await ready).partition?.(id, parts, watch)),
      restore: async (from, to, watch) => need((await ready).restore?.(from, to, watch)),
      createImage: async (wish, watch) => need((await ready).createImage?.(wish, watch)),
      openImage: async (path, password) => need((await ready).openImage?.(path, password)),
      createSnapshot: async (id, name) => need((await ready).createSnapshot?.(id, name)),
      removeSnapshots: async (id, gone) => need((await ready).removeSnapshots?.(id, gone)),
      report: async (id, signal) => need((await ready).report?.(id, signal)),
    },
    stop: () => {
      over = true;
      stop();
    },
  };
}
