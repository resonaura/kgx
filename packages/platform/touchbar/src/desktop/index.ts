/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
import { createLogger } from '@kgx/log';
import type { TouchBarSnapshot } from '../index.js';
import { macTouchBar } from './macos.js';
import { linuxTouchBar } from './linux.js';

const touchbarLog = createLogger('touchbar');

export function openTouchBar(
  action: (id: string, revision: number) => void,
  active: () => boolean,
) {
  let backend: { update(model: TouchBarSnapshot): void; detach(): void; close(): void } | undefined;
  let status: 'available' | 'unsupported' | 'failed' = 'unsupported';
  try {
    backend =
      process.platform === 'darwin'
        ? macTouchBar(action, active)
        : process.platform === 'linux'
          ? linuxTouchBar(action, active)
          : undefined;
    if (backend) status = 'available';
  } catch (error) {
    status = 'failed';
    touchbarLog.warn(
      'Touch Bar unavailable',
      error instanceof Error ? error : 'Native initialization failed.',
    );
  }
  return {
    status,
    update: (model: TouchBarSnapshot) => backend?.update(model),
    detach: () => backend?.detach(),
    close: () => backend?.close(),
  };
}

export { macTouchBar } from './macos.js';
