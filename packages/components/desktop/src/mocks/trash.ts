/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { FileOperation, FileSystemAdapter } from '@kgx/ui';
import type { TrashPort, TrashState } from '../core/ports.js';
import { createValue } from '../core/value.js';

const TRASH_OPS = new Set<FileOperation['type']>([
  'trash',
  'restore',
  'delete',
  'emptyTrash',
  'undo',
]);

/**
 * Wraps a `FileSystemAdapter` to keep a live `TrashPort` in sync with Trash contents.
 * Works identically on the in-memory simulator disk and the browser persistent filesystem.
 */
export function createDiskTrash(
  disk: FileSystemAdapter,
  onOpen: (trashId: string) => void,
): {
  readonly disk: FileSystemAdapter;
  readonly port: TrashPort;
  readonly stop: () => void;
} {
  const trashId = disk.trashId ?? 'Trash';
  const state = createValue<TrashState>({ count: 0 });
  const listeners = new Set<() => void>();
  const notify = (): void => {
    for (const listener of listeners) listener();
  };

  let alive = true;
  const refresh = async (): Promise<void> => {
    if (!alive) return;
    try {
      const controller = new AbortController();
      const listing = await disk.list(trashId, { signal: controller.signal });
      const count = listing.entries.length;
      if (state.state().count !== count) state.set(() => ({ count }));
    } catch {
      // Trash folder missing on a custom mock disk.
    }
  };

  const unsub = disk.subscribe?.(() => {
    void refresh();
    notify();
  });
  void refresh();

  const wrappedDisk: FileSystemAdapter = {
    ...disk,
    subscribe: (listener) => {
      listeners.add(listener);
      const leave = disk.subscribe?.(listener);
      return () => {
        listeners.delete(listener);
        leave?.();
      };
    },
    ...(disk.execute
      ? {
          execute: async (operation, signal, watch) => {
            const result = await disk.execute!(operation, signal, watch);
            if (TRASH_OPS.has(operation.type)) {
              await refresh();
              notify();
            }
            return result;
          },
        }
      : {}),
  };

  const port: TrashPort = {
    state: state.state,
    subscribe: state.subscribe,
    open: () => onOpen(trashId),
    empty: async () => {
      if (!disk.execute) return;
      const controller = new AbortController();
      await disk.execute({ type: 'emptyTrash' }, controller.signal);
      await refresh();
      notify();
    },
    drop: async (paths) => {
      if (!disk.execute || paths.length === 0) return;
      const controller = new AbortController();
      for (const id of paths) {
        try {
          await disk.execute({ type: 'trash', id }, controller.signal);
        } catch {
          // Ignore protected or already-trashed items.
        }
      }
      await refresh();
      notify();
    },
  };

  return {
    disk: wrappedDisk,
    port,
    stop: () => {
      alive = false;
      unsub?.();
    },
  };
}
