/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { join } from 'node:path';
import type { DisplaysPort } from '@kgx/desktop';
import { DBusConnection } from '@kgx/platform-desktop';
import { configFolder } from '../../apps/folders.js';
import { openStore } from '../store.js';
import { openHostDisplays } from './manager.js';
import { offerDisplays } from './shared.js';
import { openSway } from './sway.js';

export interface OpenDisplaysOptions {
  readonly env: Readonly<Record<string, string | undefined>>;
  /** What the window of the shell calls itself. */
  readonly appId: string;
  readonly report: (message: string) => void;
}

export interface OpenedDisplays {
  readonly port: DisplaysPort;
  readonly stop: () => void;
}

/**
 * The displays, when the shell runs on Sway, with its window over all of them. Anywhere else there
 * is nothing, and the shell has the one screen that its window is on.
 */
export async function openDisplays({
  env,
  appId,
  report,
}: OpenDisplaysOptions): Promise<OpenedDisplays | undefined> {
  const path = env.SWAYSOCK;
  if (!path) return undefined;
  const store = openStore(join(configFolder(env), 'displays.json'), report);
  const { port, stop } = await openHostDisplays({
    store,
    report,
    sway: async (changed) => {
      const sway = await openSway(path, changed, report);
      const window = `[app_id="${appId}"]`;
      const over = 'fullscreen enable global';
      await sway
        .run(`for_window ${window} ${over}`)
        .catch((error: unknown) => report(String(error)));
      // The window may be there already. When it is not, there is nothing to find.
      await sway.run(`${window} ${over}`).catch(() => undefined);
      return sway;
    },
  });
  const stops = [stop];
  try {
    const bus = await DBusConnection.session({ ...env });
    stops.push(() => bus.close());
    stops.push(await offerDisplays(bus, port));
  } catch (error) {
    report(`Displays: ${String(error)}`);
  }
  return {
    port,
    stop: () => {
      for (const each of stops.toReversed()) each();
    },
  };
}
