/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { FileEntry, FileSystemAdapter } from '@kgx/ui';

const PROGRAMS = 'Applications';
const isProgram = ({ id }: FileEntry): boolean => id.startsWith('app/');

/** The same disk, whose programs are called as in the Dock: in the language of the person. */
export function withNames(
  disk: FileSystemAdapter,
  localize: (value: string) => string,
): FileSystemAdapter {
  return {
    ...disk,
    list: async (folder, options) => {
      const { query = '', ...rest } = options;
      const wanted = query.trim().toLocaleLowerCase();
      // A program is found by both of its names, so the disk gives all of them.
      const all = folder === PROGRAMS && wanted !== '';
      const page = await disk.list(folder, all ? rest : options);
      const entries = page.entries.flatMap((entry) => {
        if (!isProgram(entry)) return [entry];
        const name = localize(entry.name);
        const found = [name, entry.name].some((one) => one.toLocaleLowerCase().includes(wanted));
        return all && !found ? [] : [{ ...entry, name }];
      });
      return {
        ...page,
        entries,
        path: page.path.map((one) =>
          one.id === PROGRAMS ? { ...one, name: localize(one.name) } : one,
        ),
      };
    },
  };
}
