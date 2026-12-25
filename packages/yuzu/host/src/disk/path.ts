/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { FsError } from '../port/fs.js';

/** The names on the way to `path`, which starts at the root. `.` and `..` are resolved. */
export function split(path: string): readonly string[] {
  if (!path.startsWith('/') || path.includes('\0'))
    throw new FsError('invalid', path, 'A path starts at the root.');
  const names: string[] = [];
  for (const name of path.split('/')) {
    if (name === '' || name === '.') continue;
    if (name === '..') names.pop();
    else names.push(name);
  }
  return names;
}

export const join = (folder: string, name: string): string =>
  folder === '/' ? `/${name}` : `${folder}/${name}`;

export const nameOf = (path: string): string => split(path).at(-1) ?? '/';

export const folderOf = (path: string): string => `/${split(path).slice(0, -1).join('/')}`;

export function checkName(name: string, path: string): void {
  const bytes = new TextEncoder().encode(name).length;
  if (name === '' || name === '.' || name === '..' || /[/\0]/.test(name) || bytes > 255)
    throw new FsError('invalid', path, 'This name cannot be used for a file.');
}

/** `name`, or the first of `name 2`, `name 3`, … that is not taken. The ending stays. */
export function freeName(name: string, taken: (name: string) => boolean): string {
  if (!taken(name)) return name;
  const dot = name.lastIndexOf('.');
  const [stem, ending] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
  for (let count = 2; ; count += 1) {
    const next = `${stem} ${count}${ending}`;
    if (!taken(next)) return next;
  }
}
