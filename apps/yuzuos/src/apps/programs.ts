/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { access, constants } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { DBusConnection } from '@kgx/platform-desktop';
import { openRegistry, type Env, type Registry } from '@kgx/yuzu-registry/node';
import { flatpakBackend, hasPackageKit, packageKit } from '../services/packages.js';
import { cacheFolder, trustedFile } from './folders.js';

const here = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

export interface ProgramsOptions {
  readonly env: Env;
  /** Where the bundles of the system are, when not where the build puts them. */
  readonly bundles?: string;
  readonly system: DBusConnection | null;
  readonly trash: (path: string) => Promise<void>;
  readonly report: (message: string) => void;
}

async function hasCommand(env: Env, name: string): Promise<boolean> {
  for (const folder of (env.PATH ?? '').split(':').filter(Boolean)) {
    const found = await access(join(folder, name), constants.X_OK).then(
      () => true,
      () => false,
    );
    if (found) return true;
  }
  return false;
}

/** The programs of this computer. The shell and Files each look for themselves. */
export async function openPrograms(options: ProgramsOptions): Promise<Registry> {
  const { env, bundles, system, trash, report } = options;
  const [flatpak, packages] = await Promise.all([
    hasCommand(env, 'flatpak'),
    system ? hasPackageKit(system).catch(() => false) : false,
  ]);
  return openRegistry({
    env,
    system: bundles ?? here('../../dist/programs'),
    share: [here('../../share')],
    cache: join(cacheFolder(env), 'programs'),
    trusted: trustedFile(env),
    trash,
    backends: {
      ...(flatpak ? { flatpak: flatpakBackend() } : {}),
      ...(system && packages ? { package: packageKit(system) } : {}),
    },
    report,
  });
}
