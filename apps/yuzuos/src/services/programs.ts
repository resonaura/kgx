/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { DBusConnection } from '@kgx/platform-desktop';
import { text, texts } from './bus.js';

const NAME = 'com.kazumigx.YuzuOS';
const PATH = '/com/kazumigx/YuzuOS/Programs';
const FACE = 'com.kazumigx.YuzuOS.Programs';

/** Lets programs ask the shell for others: only the shell can start those in bundles. */
export const sharePrograms = (
  bus: DBusConnection,
  open: (id: string, files: readonly string[]) => void,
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
    },
  });

/** Asks the shell for a program. False when no shell runs. */
export async function askShell(
  bus: DBusConnection,
  id: string,
  files: readonly string[],
): Promise<boolean> {
  if (!(await bus.hasOwner(NAME))) return false;
  const body = [id, files];
  await bus.call({
    destination: NAME,
    path: PATH,
    interface: FACE,
    member: 'Open',
    signature: 'sas',
    body,
  });
  return true;
}
