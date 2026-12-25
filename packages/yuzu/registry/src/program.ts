/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { AppInfo } from '@kgx/yuzu-host';
import type { DesktopEntry } from './entry.js';
import type { Manifest } from './manifest/manifest.js';

/**
 * Where a program came from:
 * - `system`: a bundle that is a part of the system;
 * - `bundle` and `image`: a bundle or an AppImage in the folder of the person;
 * - `flatpak` and `package`: something that another program installed for all or for one;
 * - `entry`: a desktop entry that the person has alone, such as a page of the web.
 */
export type Origin = 'system' | 'bundle' | 'image' | 'flatpak' | 'package' | 'entry';

/** A program of the system, whatever it came from. `path` is its bundle, its file or its entry. */
export interface Program extends DesktopEntry {
  readonly origin: Origin;
  readonly version?: string;
  readonly manifest?: Manifest;
  readonly modified: number;
  /** In bytes, once it is counted. */
  readonly size?: number;
  readonly removable: boolean;
  /** It is made for another system: it is shown, and cannot start. */
  readonly elsewhere?: boolean;
}

/** Nobody has looked at these but the person, who says so before the first start. */
export const isForeign = ({ origin }: Program): boolean =>
  origin === 'bundle' || origin === 'image';

/** One word of a command line, by the rules of desktop entries. */
export const quoted = (word: string): string =>
  `"${word.replace(/["`$\\]/g, '\\$&').replaceAll('%', '%%')}"`;

export const appInfoOf = ({ id, name, version, categories, types, origin }: Program): AppInfo => ({
  id,
  name,
  ...(version === undefined ? {} : { version }),
  categories,
  opens: types,
  system: origin === 'system',
});
