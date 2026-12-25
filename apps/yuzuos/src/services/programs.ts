/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { DBusConnection } from '@kgx/platform-desktop';
import { text, texts } from './bus.js';

const NAME = 'com.kazumigx.YuzuOS';
const PATH = '/com/kazumigx/YuzuOS/Programs';
const FACE = 'com.kazumigx.YuzuOS.Programs';

/** Lets programs ask the shell for others: only the shell can start those in bundles. */
export const sharePrograms = (
  bus: DBusConnection,
  {
    open,
    remove,
  }: {
    readonly open: (id: string, files: readonly string[]) => void;
    /** Asks the person first. */
    readonly remove: (id: string) => void;
  },
): (() => void) =>
  bus.export(PATH, {
    name: FACE,
    methods: {
      Open: {
        in: 'sas',
        out: '',
        call: ([id, files]) => {
          open(text(id), texts(files));
          return [];
        },
      },
      Remove: {
        in: 's',
        out: '',
        call: ([id]) => {
          remove(text(id));
          return [];
        },
      },
    },
  });

async function call(
  bus: DBusConnection,
  member: string,
  signature: string,
  body: readonly unknown[],
): Promise<boolean> {
  if (!(await bus.hasOwner(NAME))) return false;
  await bus.call({ destination: NAME, path: PATH, interface: FACE, member, signature, body });
  return true;
}

/** Asks the shell for a program. False when no shell runs. */
export const askShell = (
  bus: DBusConnection,
  id: string,
  files: readonly string[],
): Promise<boolean> => call(bus, 'Open', 'sas', [id, files]);

/** Asks the shell to remove a program, which asks the person. False when no shell runs. */
export const askRemoval = (bus: DBusConnection, id: string): Promise<boolean> =>
  call(bus, 'Remove', 's', [id]);
