/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createValue, type Volume, type VolumesPort } from '@kgx/desktop';
import { readMounts, type Mount } from '@kgx/yuzu-host/node';
import { fields, number, text, type Properties, type Service } from './bus.js';
import { addressOf, isRemote, readShares, runGio } from './shares.js';

const ROOT = '/org/freedesktop/UDisks2';
const FACE = 'org.freedesktop.UDisks2';
const OBJECTS = 'org.freedesktop.DBus.ObjectManager';
/** Nothing tells of a server that was connected elsewhere, so it is looked for so often. */
const LOOK_MS = 5000;
/** Where disks for people are, and not those for the system. */
const OURS = /^\/(media|run\/media|mnt)\//;

/** `/media/stick` from the bytes of a path with a zero at the end. */
const pathOf = (bytes: unknown): string =>
  Array.isArray(bytes)
    ? Buffer.from(bytes.filter((byte) => typeof byte === 'number' && byte !== 0)).toString('utf8')
    : '';

interface Disk {
  readonly volume: Volume;
  readonly drive: string;
  readonly ejects: boolean;
  readonly powersOff: boolean;
  /** The part of the drive that is locked, of a disk that was opened with a password. */
  readonly behind?: string;
}

/** The disks among all objects of the service, without those of the system. */
export function disksOf(objects: Properties): readonly Disk[] {
  return Object.entries(objects).flatMap(([id, faces]): readonly Disk[] => {
    const all = fields(faces);
    const block = fields(all[`${FACE}.Block`]);
    const system = all[`${FACE}.Filesystem`];
    const locked = all[`${FACE}.Encrypted`];
    if (block.HintIgnore === true) return [];
    if (system === undefined) {
      // Once it is unlocked, the disk behind it is shown in its place.
      if (locked === undefined || objects[text(fields(locked).CleartextDevice)] !== undefined)
        return [];
      if (block.HintSystem === true) return [];
    }
    const points = fields(system).MountPoints;
    const behind = text(block.CryptoBackingDevice);
    const outer =
      objects[behind] === undefined ? block : fields(fields(objects[behind])[`${FACE}.Block`]);
    const paths = Array.isArray(points) ? points.map(pathOf) : [];
    const path = paths.find((one) => OURS.test(one));
    // The root, `/boot` and the like are open somewhere else, or are said to be of the system.
    if (path === undefined && (paths.length > 0 || block.HintSystem === true)) return [];
    const drive = text(outer.Drive);
    const about = fields(fields(objects[drive])[`${FACE}.Drive`]);
    const removable =
      about.Removable === true || about.Ejectable === true || about.ConnectionBus === 'usb';
    const size = number(block.Size);
    const model = [text(about.Vendor), text(about.Model)].filter(Boolean).join(' ');
    return [
      {
        drive,
        ejects: about.Ejectable === true,
        powersOff: about.CanPowerOff === true,
        ...(outer === block ? {} : { behind }),
        volume: {
          id,
          name: text(block.HintName) || text(block.IdLabel) || model || 'Disk',
          kind: removable ? 'removable' : 'disk',
          ...(path === undefined ? {} : { path }),
          ...(size > 0 ? { size } : {}),
          ejectable: true,
          ...(locked === undefined ? {} : { locked: true }),
        },
      },
    ];
  });
}

export interface VolumesOptions {
  /** UDisks2 on the bus of the system. Without it disks are seen, but not opened or ejected. */
  readonly disks?: Service;
  /** The folder where `gvfs` shows servers: `$XDG_RUNTIME_DIR/gvfs`. */
  readonly shares: string;
  readonly report: (message: string) => void;
  readonly mounts?: () => Promise<readonly Mount[]>;
  readonly gio?: typeof runGio;
}

/** The disks and the servers of this computer. */
export async function openVolumes(
  options: VolumesOptions,
): Promise<{ readonly port: VolumesPort; readonly stop: () => void }> {
  const { disks, shares, report, mounts = readMounts, gio = runGio } = options;
  const { state, subscribe, set } = createValue<readonly Volume[]>([]);
  let local: readonly Disk[] = [];
  const show = (next: readonly Volume[]): void =>
    set((before) => (JSON.stringify(before) === JSON.stringify(next) ? before : next));
  const look = async (): Promise<void> => {
    const [mounted, servers] = await Promise.all([mounts(), readShares(shares)]);
    const known = new Set(local.map(({ volume }) => volume.path));
    const others = mounted
      .filter((mount) => !known.has(mount.path) && (isRemote(mount) || OURS.test(mount.path)))
      .map((mount): Volume => ({
        id: mount.path,
        name: mount.path.split('/').at(-1) ?? mount.path,
        kind: isRemote(mount) ? 'network' : 'disk',
        path: mount.path,
        // It takes more rights than the person has.
        ejectable: false,
        ...(isRemote(mount) ? { address: mount.source } : {}),
      }));
    show([...local.map(({ volume }) => volume), ...others, ...servers]);
  };
  const again = async (): Promise<void> => {
    if (disks) {
      const [objects] = await disks.call(ROOT, `${OBJECTS}.GetManagedObjects`);
      local = disksOf(fields(objects));
    }
    await look();
  };
  const unfollow = await disks?.follow(again, report, [
    [OBJECTS, 'InterfacesAdded'],
    [OBJECTS, 'InterfacesRemoved'],
  ]);
  if (!disks) await look();
  let looking = false;
  const timer = setInterval(() => {
    if (looking) return;
    looking = true;
    look()
      .catch((error: unknown) => report(`Disks: ${String(error)}`))
      .finally(() => (looking = false));
  }, LOOK_MS);
  timer.unref();

  const call = (
    path: string,
    member: string,
    ...before: readonly string[]
  ): Promise<readonly unknown[]> =>
    disks?.call(path, `${FACE}.${member}`, `${'s'.repeat(before.length)}a{sv}`, [
      ...before,
      new Map(),
    ]) ?? Promise.reject(new Error('This computer has no service for disks.'));
  return {
    port: {
      state,
      subscribe,
      mount: async (id, password) => {
        const volume = state().find((one) => one.id === id);
        if (volume?.path !== undefined) return volume.path;
        let disk = id;
        if (volume?.locked === true) {
          if (password === undefined) throw new Error('This disk opens only with a password.');
          const [clear] = await call(id, 'Encrypted.Unlock', password).catch((cause: unknown) => {
            throw new Error('This is not the password of the disk.', { cause });
          });
          disk = text(clear);
        }
        const [path] = await call(disk, 'Filesystem.Mount');
        await again();
        return text(path);
      },
      eject: async (id) => {
        const volume = state().find((one) => one.id === id);
        if (!volume?.ejectable) throw new Error('This disk cannot be ejected.');
        if (volume.kind === 'network') {
          await gio(['mount', '-u', id]);
          return again();
        }
        const disk = local.find((one) => one.volume.id === id);
        // All parts of a stick go together: it is taken out as one.
        const parts = local.filter(
          ({ drive, volume: { path } }) => drive === disk?.drive && path !== undefined,
        );
        for (const part of parts) {
          await call(part.volume.id, 'Filesystem.Unmount');
          if (part.behind !== undefined) await call(part.behind, 'Encrypted.Lock');
        }
        if (disk?.volume.kind === 'removable') {
          if (disk.ejects) await call(disk.drive, 'Drive.Eject');
          else if (disk.powersOff) await call(disk.drive, 'Drive.PowerOff');
        }
        await again();
      },
      connect: async (address, login, trusted) => {
        const url = addressOf(address, login);
        const before = new Set((await readShares(shares)).map(({ id }) => id));
        const words = ['mount', ...(login || url.includes('@') ? [] : ['-a']), url];
        await (trusted === true ? gio(words, login, { trusted }) : gio(words, login));
        await again();
        const found = await readShares(shares);
        const { hostname, pathname } = new URL(url);
        const share = decodeURIComponent(pathname.split('/')[1] ?? '').toLowerCase();
        const one =
          found.find(({ id }) => !before.has(id)) ??
          found.find(({ address: at = '' }) => {
            const own = URL.parse(at);
            return (
              own?.hostname.toLowerCase() === hostname.toLowerCase() &&
              (share === '' || own.pathname.slice(1).toLowerCase() === share)
            );
          });
        if (!one?.path) throw new Error('The server is connected, but its files are not shown.');
        return one.path;
      },
    },
    stop: () => {
      clearInterval(timer);
      unfollow?.();
    },
  };
}
