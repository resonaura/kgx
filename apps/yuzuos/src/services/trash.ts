/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createValue, type DesktopPorts, type TrashState } from '@kgx/desktop';
import type { LocalFiles } from '@kgx/yuzu-host/node';

const LOOK_AGAIN = 3000;

/** The trash of the person for the dock: how much is in it, and what can be done with it. */
export function openTrash(
  files: Pick<LocalFiles, 'trashed' | 'trash' | 'emptyTrash'>,
  open: () => void,
): { readonly port: NonNullable<DesktopPorts['trash']>; readonly stop: () => void } {
  const state = createValue<TrashState>({ count: 0 });
  const look = async (): Promise<void> => {
    try {
      const { length } = await files.trashed();
      if (state.state().count !== length) state.set(() => ({ count: length }));
    } catch {
      // Trash directory may not exist yet on a fresh Linux profile.
    }
  };
  void look();
  const timer = setInterval(() => void look(), LOOK_AGAIN);
  return {
    port: {
      state: state.state,
      subscribe: state.subscribe,
      open,
      empty: async () => {
        await files.emptyTrash();
        await look();
      },
      drop: async (paths) => {
        for (const path of paths) await files.trash(path);
        await look();
      },
    },
    stop: () => clearInterval(timer),
  };
}
