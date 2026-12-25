/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { DBusConnection } from '@kgx/platform-desktop';
import { texts } from './bus.js';

const NAME = 'org.freedesktop.FileManager1';
const PATH = '/org/freedesktop/FileManager1';
/** Nobody wants more windows than this from one question. */
const MOST = 20;

/** The paths in what another program sends; what is no file of this computer is left out. */
const pathsIn = (value: unknown): readonly string[] =>
  texts(value).flatMap((uri) => {
    try {
      return [fileURLToPath(uri, { windows: false })];
    } catch {
      return [];
    }
  });

/** The folders that some entries lie in, each with those of them that are in it. */
export function byFolder(paths: readonly string[]): ReadonlyMap<string, readonly string[]> {
  const found = new Map<string, readonly string[]>();
  for (const path of paths) {
    // A folder may be written with a stroke at its end.
    const plain = path.replace(/(?<=.)\/+$/, '');
    const folder = dirname(plain);
    found.set(folder, [...(found.get(folder) ?? []), plain]);
  }
  return found;
}

export interface RevealOptions {
  readonly bus: DBusConnection;
  /** Shows a folder, with these entries chosen in it. */
  readonly show: (folder: string, chosen?: readonly string[]) => void;
}

/** Answers `Show in Folder` of other programs, such as a browser for what it has downloaded. */
export async function openReveal({ bus, show }: RevealOptions): Promise<() => void> {
  const items = ([uris]: readonly unknown[]): [] => {
    for (const [folder, chosen] of [...byFolder(pathsIn(uris))].slice(0, MOST))
      show(folder, chosen);
    return [];
  };
  const unexport = bus.export(PATH, {
    name: NAME,
    methods: {
      ShowFolders: {
        in: 'ass',
        out: '',
        call: ([uris]) => {
          for (const folder of pathsIn(uris).slice(0, MOST)) show(folder);
          return [];
        },
      },
      ShowItems: { in: 'ass', out: '', call: items },
      ShowItemProperties: { in: 'ass', out: '', call: items },
    },
  });
  if (!(await bus.requestName(NAME))) {
    unexport();
    throw new Error('Another file manager answers other programs.');
  }
  return unexport;
}
