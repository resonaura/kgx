/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { openRegistry, type Env, type Registry } from '@kgx/yuzu-registry/node';

/** The programs of a computer that has only what lies in `home` and in `system`. */
export const programsAt = (
  home: string,
  {
    env = { HOME: home, XDG_DATA_DIRS: '/nowhere' },
    system = join(home, 'none'),
    share = [],
  }: { readonly env?: Env; readonly system?: string; readonly share?: readonly string[] } = {},
): Promise<Registry> =>
  openRegistry({
    env,
    system,
    share,
    cache: join(home, 'cache'),
    trusted: join(home, 'trusted.json'),
    trash: (path) => rm(path, { recursive: true }),
    report: (message) => console.error(message),
  });
