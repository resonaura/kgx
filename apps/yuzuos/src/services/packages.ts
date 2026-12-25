/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { DBusConnection } from '@kgx/platform-desktop';
import type { PackageBackend } from '@kgx/yuzu-registry/node';
import { number, Service, text, texts } from './bus.js';

const NAME = 'org.freedesktop.PackageKit';
const PATH = '/org/freedesktop/PackageKit';
const WORK = `${NAME}.Transaction`;
/** Bits of the service: only what is installed, and only to see what would happen. */
const INSTALLED = 1n << 2n;
const SIMULATE = 1n << 2n;
const REMOVING = 13;
const SUCCESS = 1;
const LONGEST_MS = 10 * 60_000;

const run = promisify(execFile);

/** Removes through the program `flatpak`, from where it was installed: for the person or for all. */
export const flatpakBackend = (command = 'flatpak'): PackageBackend => ({
  remove: async ({ flatpak, path, name }) => {
    if (flatpak === undefined || !/^[A-Za-z][\w.-]*$/.test(flatpak))
      throw new Error(`“${name}” does not say what it is called in Flatpak.`);
    const where = path.startsWith('/var/lib/flatpak/') ? '--system' : '--user';
    try {
      await run(command, ['uninstall', '--noninteractive', where, flatpak], {
        timeout: LONGEST_MS,
      });
    } catch (error) {
      const said = error instanceof Error && 'stderr' in error ? text(error.stderr).trim() : '';
      throw new Error(said || `Flatpak does not remove “${name}”.`, { cause: error });
    }
  },
});

interface Outcome {
  /** What the transaction told of packages: its kind, its name for the service, its words. */
  readonly packages: readonly { readonly info: number; readonly id: string }[];
}

/** Removes packages of the system through PackageKit, which asks for the rights itself. */
export function packageKit(bus: DBusConnection): PackageBackend {
  const service = new Service(bus, NAME);
  /** One transaction: it begins with `member` and ends when the service says so. */
  const transact = async (
    member: string,
    signature: string,
    body: readonly unknown[],
  ): Promise<Outcome> => {
    const [made] = await service.call(PATH, `${NAME}.CreateTransaction`);
    const path = text(made);
    const packages: { info: number; id: string }[] = [];
    let failure = '';
    const stops: (() => Promise<void>)[] = [];
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const over = new Promise<number>((resolve, reject) => {
        const hear = async (
          signal: string,
          act: (values: readonly unknown[]) => void,
        ): Promise<void> => {
          stops.push(await bus.subscribe({ interface: WORK, member: signal, path }, act));
        };
        timer = setTimeout(
          () => reject(new Error('The package service does not answer.')),
          LONGEST_MS,
        );
        Promise.all([
          hear('Package', ([info, id]) => packages.push({ info: number(info), id: text(id) })),
          hear('ErrorCode', ([, words]) => (failure = text(words))),
          hear('Finished', ([exit]) => resolve(number(exit))),
        ])
          .then(async () => {
            await service.call(path, `${WORK}.SetHints`, 'as', [['interactive=true']]);
            await service.call(path, `${WORK}.${member}`, signature, body);
          })
          .catch(reject);
      });
      if ((await over) !== SUCCESS) throw new Error(failure || 'The package service gave up.');
      return { packages };
    } finally {
      clearTimeout(timer);
      await Promise.all(stops.map((stop) => stop()));
    }
  };
  return {
    remove: async ({ path, name }) => {
      const { packages } = await transact('SearchFiles', 'tas', [INSTALLED, [path]]);
      const [found] = packages;
      if (!found) throw new Error(`No package has “${name}”.`);
      const what = [[found.id], false, false] as const;
      // Without others that need it, or the service would take them along.
      const trial = await transact('RemovePackages', 'tasbb', [SIMULATE, ...what]);
      const others = trial.packages.filter(({ info, id }) => info === REMOVING && id !== found.id);
      if (others.length > 0) {
        const names = others.map(({ id }) => id.split(';')[0]).join(', ');
        throw new Error(`These need it and would go as well: ${names}.`);
      }
      await transact('RemovePackages', 'tasbb', [0n, ...what]);
    },
  };
}

/** Whether the service is there, running or not: it is started when it is asked. */
export async function hasPackageKit(bus: DBusConnection): Promise<boolean> {
  const [names] = await bus.call({
    destination: 'org.freedesktop.DBus',
    path: '/org/freedesktop/DBus',
    interface: 'org.freedesktop.DBus',
    member: 'ListActivatableNames',
  });
  return texts(names).includes(NAME);
}
