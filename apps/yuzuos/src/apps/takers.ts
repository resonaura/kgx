/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { AppsPort } from '@kgx/desktop';
import type { Opening } from '@kgx/yuzu-files';

/** The programs that open every one of these files. */
export async function takersOf(
  { typeOf, appsFor }: Pick<Opening, 'typeOf' | 'appsFor'>,
  paths: readonly string[],
): Promise<readonly string[]> {
  const kinds = [...new Set(await Promise.all(paths.map((path) => typeOf(path))))];
  const [first = [], ...others] = await Promise.all(
    kinds.map(async (kind) => (await appsFor(kind)).map(({ id }) => id)),
  );
  return first.filter((id) => others.every((ids) => ids.includes(id)));
}

/** Tells the dock whose icons take the files in the hand. */
export const withTakers = <Apps extends AppsPort>(apps: Apps, opening: Opening): Apps => ({
  ...apps,
  takers: (paths) => takersOf(opening, paths),
});
