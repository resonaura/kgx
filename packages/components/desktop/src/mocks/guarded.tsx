/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { BatteryState } from '@kgx/shell';
import type { Value } from '../core/value.js';
import type { CalculatorHost } from '../programs/calculator/index.js';
import type { SystemMonitorBackend } from '../programs/monitor/index.js';
import { guarded } from '../programs/broken.js';
import { PrintSheet } from '../programs/print/index.js';
import type { Guests } from './guests.js';
import { createPrograms } from './programs.js';
import type { MockSystem } from './system.js';
import { useProgramWindow } from './window.js';
import type { ProgramWindow } from '../programs/host.js';

export interface NativeStandHooks {
  readonly monitorBackend?: SystemMonitorBackend;
  readonly clipboard?: Pick<CalculatorHost, 'copy' | 'paste'>;
  readonly battery?: Value<BatteryState>;
  readonly hotPrograms?: HotProgramRegistry;
  /** Disables demo seed data in Notes, Calendar, Messages, and Movies offline fallback on native desktop. */
  readonly cleanStart?: boolean;
}

export type HotProgramRenderer = (ctx: {
  readonly id: number;
  readonly app: string;
  readonly window: ProgramWindow;
  readonly system: MockSystem;
}) => React.ReactNode;

/**
 * Per-program atomic hot-reload registry: updating a single `appId` re-renders ONLY windows of
 * that program without remounting the shell, other apps, or the native GPU window.
 */
export interface HotProgramRegistry {
  readonly get: (appId: string) => {
    readonly version: number;
    readonly render?: HotProgramRenderer;
  };
  readonly subscribe: (appId: string, listener: () => void) => () => void;
  readonly set: (appId: string, render?: HotProgramRenderer) => void;
  readonly bump: (appId: string) => void;
}

export function createHotProgramRegistry(): HotProgramRegistry {
  const entries = new Map<
    string,
    { readonly version: number; readonly render?: HotProgramRenderer }
  >();
  const listeners = new Map<string, Set<() => void>>();
  const EMPTY = { version: 0 } as const;

  const notify = (appId: string): void => {
    const set = listeners.get(appId);
    if (!set) return;
    for (const fn of Array.from(set)) fn();
  };

  return {
    get: (appId) => entries.get(appId) ?? EMPTY,
    subscribe(appId, listener) {
      let set = listeners.get(appId);
      if (!set) {
        set = new Set();
        listeners.set(appId, set);
      }
      set.add(listener);
      return () => {
        set?.delete(listener);
      };
    },
    set(appId, render) {
      const prev = entries.get(appId)?.version ?? 0;
      entries.set(appId, { version: prev + 1, ...(render ? { render } : {}) });
      notify(appId);
    },
    bump(appId) {
      const prev = entries.get(appId);
      entries.set(appId, {
        version: (prev?.version ?? 0) + 1,
        ...(prev?.render ? { render: prev.render } : {}),
      });
      notify(appId);
    },
  };
}

function HotProgramSlot({
  registry,
  id,
  app,
  system,
  fallback,
}: {
  readonly registry: HotProgramRegistry;
  readonly id: number;
  readonly app: string;
  readonly system: MockSystem;
  readonly fallback: () => React.ReactNode;
}): React.ReactElement {
  const window = useProgramWindow({ id, system });
  const entry = React.useSyncExternalStore(
    React.useCallback((cb) => registry.subscribe(app, cb), [registry, app]),
    () => registry.get(app),
    () => registry.get(app),
  );
  return (
    <React.Fragment key={entry.version}>
      {entry.render ? entry.render({ id, app, window, system }) : fallback()}
    </React.Fragment>
  );
}

/** The programs of the desktop on a page, where they all draw in one tree: each has its guard. */
export const createGuardedPrograms = (
  guests: Guests,
  parts: Parameters<typeof createPrograms>[0],
  more: Parameters<typeof createPrograms>[1],
  files: Parameters<typeof createPrograms>[2],
  terminal?: Parameters<typeof createPrograms>[3],
  hotPrograms?: HotProgramRegistry,
  cleanStart = false,
) => {
  const draw = createPrograms(parts, more, files, terminal, cleanStart);
  return guarded((id, app: string, system: MockSystem) => {
    const guest = guests.of(app);
    const renderDefault = () => (guest ? guest.draw({ id, system }) : draw(id, app, system));
    return (
      <>
        {hotPrograms ? (
          <HotProgramSlot
            registry={hotPrograms}
            id={id}
            app={app}
            system={system}
            fallback={renderDefault}
          />
        ) : (
          renderDefault()
        )}
        <PrintSheet desk={guests.printing} window={id} />
      </>
    );
  });
};
