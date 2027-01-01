/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { join } from 'node:path';
import type { ContinuityPort, FocusPort } from '@kgx/desktop';
import type { Compositor } from '@kgx/spaces';
import type { Env } from '@kgx/yuzu-registry/node';
import type { Notices } from '../notices.js';
import { openLinuxContinuityBridge } from './bridge.js';
import { startEcosystemSupervisor } from './supervisor.js';

export interface OpenedEcosystem {
  readonly focus: FocusPort;
  readonly continuity: ContinuityPort;
  readonly stop: () => void;
}

/**
 * Starts and supervises all built-in YuzuOS ecosystem daemons (`yuzu-apple-authd`,
 * `yuzu-continuityd`, `yuzu-msgd`) and binds them into the live Wayland compositor & shell.
 */
export function openEcosystem(options: {
  readonly root: string;
  readonly env: Env;
  readonly compositor: Compositor;
  readonly notices?: Notices | null;
  readonly openMessages: (chatGuid?: string) => void;
  readonly report: (message: string) => void;
}): OpenedEcosystem {
  const supervisor = startEcosystemSupervisor({
    appleAuthdBin: join(options.root, 'dist/apple/yuzu-apple-authd'),
    continuitydBin: join(options.root, 'dist/daemons/yuzu-continuityd'),
    msgdBin: join(options.root, 'dist/daemons/yuzu-msgd'),
    mirrordBin: join(options.root, 'dist/daemons/yuzu-mirrord'),
    env: options.env as NodeJS.ProcessEnv,
    report: options.report,
  });
  const bridge = openLinuxContinuityBridge({
    supervisor,
    compositor: options.compositor,
    notices: options.notices,
    openMessages: options.openMessages,
    report: options.report,
  });
  return {
    focus: bridge.focus,
    continuity: bridge.continuity,
    stop: () => {
      bridge.stop();
      supervisor.stop();
    },
  };
}
