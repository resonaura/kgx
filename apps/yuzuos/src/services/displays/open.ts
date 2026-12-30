/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { join } from 'node:path';
import type { DisplaysPort } from '@kgx/desktop';
import { DBusConnection } from '@kgx/platform-desktop';
import type { Compositor } from '@kgx/spaces';
import { configFolder } from '../../apps/folders.js';
import { openStore } from '../store.js';
import { openHostDisplays } from './manager.js';
import { openNativeDisplays } from './native.js';
import { offerDisplays } from './shared.js';
import { openSway } from './sway.js';

export interface OpenDisplaysOptions {
  readonly env: Readonly<Record<string, string | undefined>>;
  /** What the window of the shell calls itself. */
  readonly appId: string;
  /** Active `@kgx/compositor` instance; used directly when running on bare-metal DRM/KMS. */
  readonly compositor?: Compositor | undefined;
  readonly report: (message: string) => void;
}

export interface OpenedDisplays {
  readonly port: DisplaysPort;
  readonly stop: () => void;
}

/**
 * Opens display management for the shell:
 * - On Sway (`SWAYSOCK` present): drives Sway outputs with `fullscreen enable global`.
 * - On bare-metal DRM (`SWAYSOCK` absent, `compositor.state().backend === 'drm'`): drives native
 *   DRM/KMS + virtual outputs directly through `@kgx/compositor`.
 * - Elsewhere (nested window without Sway): returns `undefined` so the shell uses its single window.
 */
export async function openDisplays({
  env,
  appId,
  compositor,
  report,
}: OpenDisplaysOptions): Promise<OpenedDisplays | undefined> {
  const path = env.SWAYSOCK;
  const drmCompositor =
    !path &&
    compositor !== undefined &&
    (compositor.state().backend === 'drm' || (compositor.state().outputs?.length ?? 0) > 0)
      ? compositor
      : undefined;
  if (!path && !drmCompositor) return undefined;

  const store = openStore(join(configFolder(env), 'displays.json'), report);
  const { port: basePort, stop } = await openHostDisplays(
    drmCompositor
      ? {
          store,
          report,
          backend: async (changed) => openNativeDisplays(drmCompositor, changed),
        }
      : {
          store,
          report,
          sway: async (changed) => {
            const sway = await openSway(path ?? '', changed, report);
            const window = `[app_id="${appId}"]`;
            const over = 'fullscreen enable global';
            await sway
              .run(`for_window ${window} ${over}`)
              .catch((error: unknown) => report(String(error)));
            // The window may be there already. When it is not, there is nothing to find.
            await sway.run(`${window} ${over}`).catch(() => undefined);
            return sway;
          },
        },
  );

  let virtualName: string | undefined;
  const port: DisplaysPort = drmCompositor
    ? {
        ...basePort,
        virtual: (device) => {
          if (virtualName && (!device || device.id !== virtualName)) {
            drmCompositor.removeVirtualOutput?.(virtualName);
            virtualName = undefined;
          }
          if (device) {
            const safe = `VIRTUAL-${device.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || '1'}`;
            virtualName = safe;
            drmCompositor.createVirtualOutput?.({
              id: safe,
              width: 1920,
              height: 1080,
              refreshMhz: 60_000,
            });
          }
        },
      }
    : basePort;

  const stops = [
    () => {
      if (virtualName) drmCompositor?.removeVirtualOutput?.(virtualName);
    },
    stop,
  ];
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
