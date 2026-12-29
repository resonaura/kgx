/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Library } from './library/types.js';

/** Something that Files offers to do with what is chosen. */
export interface FileAction {
  readonly id: string;
  readonly name: string;
}

/** The shortcuts that the person has made quick actions of, by their names. */
export const actionsForFiles = (library: Library | null): readonly FileAction[] =>
  (library?.shortcuts ?? [])
    .filter(({ quickAction }) => quickAction)
    .map(({ id, name }) => ({ id, name }))
    .toSorted((one, other) => one.name.localeCompare(other.name));
