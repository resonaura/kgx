/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Compositor, CompositorOutput } from '@kgx/spaces';
import type { SwayOutput } from './sway.js';

/** Desired configuration applied atomically to one output. */
export interface OutputApply {
  readonly name: string;
  readonly x: number;
  readonly y: number;
  readonly scale: number;
  readonly transform: string;
  readonly mode?: {
    readonly width: number;
    readonly height: number;
    readonly refresh: number;
  };
}

/** Display backend abstraction shared by native DRM compositor and Sway fallback. */
export interface DisplaysBackend {
  readonly outputs: () => Promise<readonly SwayOutput[]>;
  readonly apply: (updates: readonly OutputApply[]) => Promise<void>;
  readonly close: () => void;
}

function toHostOutput(output: CompositorOutput): SwayOutput {
  return {
    name: output.name,
    identity: output.identity || output.name,
    title: output.model === 'Unknown' ? '' : output.model,
    x: output.x,
    y: output.y,
    width: output.width,
    height: output.height,
    scale: output.scale > 0 ? output.scale : 1,
    transform: output.transform || 'normal',
    mode: {
      width: output.currentMode.width,
      height: output.currentMode.height,
      refresh: output.currentMode.refreshMhz,
    },
    modes: output.modes.map((m) => ({
      width: m.width,
      height: m.height,
      refresh: m.refreshMhz,
    })),
  };
}

/**
 * Drives physical and virtual DRM/KMS outputs directly through `@kgx/compositor`'s native IPC
 * bridge, without Sway or `SWAYSOCK`.
 */
export function openNativeDisplays(compositor: Compositor, changed: () => void): DisplaysBackend {
  let lastSnapshot = JSON.stringify(compositor.state().outputs ?? []);
  const unsubscribe = compositor.subscribe(() => {
    const next = JSON.stringify(compositor.state().outputs ?? []);
    if (next !== lastSnapshot) {
      lastSnapshot = next;
      changed();
    }
  });

  return {
    outputs: async () =>
      (compositor.state().outputs ?? [])
        .filter((o) => o.dpms && o.width > 0 && o.height > 0)
        .map(toHostOutput),
    apply: async (updates) => {
      if (!compositor.configureOutput) {
        throw new Error('Native DRM output configuration is not supported by this compositor.');
      }
      for (const update of updates) {
        compositor.configureOutput({
          name: update.name,
          x: update.x,
          y: update.y,
          scale: update.scale,
          transform: update.transform,
          ...(update.mode
            ? {
                width: update.mode.width,
                height: update.mode.height,
                refreshMhz: update.mode.refresh,
              }
            : {}),
        });
      }
    },
    close: () => {
      unsubscribe();
    },
  };
}
