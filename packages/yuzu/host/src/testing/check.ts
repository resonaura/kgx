/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { ConformanceCheck } from '@kgx/app/testing';
import { FsError, type FsErrorCode } from '../port/fs.js';
import type { YuzuHost } from '../port/services.js';

export interface YuzuConformanceOptions {
  /**
   * A host for each check, of a system with this program and at least one other. The checks change
   * only what they made themselves, in a folder of their own in the home folder.
   */
  readonly create: () => YuzuHost | Promise<YuzuHost>;
}

export function fail(message: string): never {
  throw new Error(message);
}

export function same(what: string, found: unknown, wanted: unknown): void {
  const [is, should] = [JSON.stringify(found), JSON.stringify(wanted)];
  if (is !== should) fail(`${what} is ${is ?? 'nothing'} and not ${should ?? 'nothing'}`);
}

/** That the call fails, and with this code. */
export async function refuses(code: FsErrorCode, call: () => Promise<unknown>): Promise<void> {
  let result: unknown;
  try {
    result = await call();
  } catch (error) {
    if (error instanceof FsError && error.code === code) return;
    throw error;
  }
  fail(`a call that has to fail with "${code}" gave ${JSON.stringify(result) ?? 'nothing'}`);
}

export const checkWith =
  ({ create }: YuzuConformanceOptions) =>
  (name: string, run: (host: YuzuHost) => Promise<void>): ConformanceCheck => ({
    name,
    run: async () => run(await create()),
  });

const folders = new Set<string>();

/** Runs `act` in a new folder in the home folder, which is removed afterwards. */
export async function inFolder(
  { fs }: YuzuHost,
  act: (folder: string) => Promise<void>,
): Promise<void> {
  const folder = `${fs.places.home}/conformance-${Date.now().toString(36)}-${folders.size}`;
  folders.add(folder);
  await fs.makeFolder(folder);
  try {
    await act(folder);
  } finally {
    await fs.remove(folder);
  }
}
