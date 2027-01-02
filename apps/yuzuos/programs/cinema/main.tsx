/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { CinemaApp, cinemaMenus, createMoviesSession } from '@kgx/desktop/programs';
import { defineProgram, type ShownWindow } from '@kgx/yuzu-host/program';
import { shareMenus } from '../../src/host/menus.js';
import { createNativeMediaProvider } from '../../src/services/media/native-provider.js';
import { createNativeStreamFrameSource } from '../../src/services/media/native-stream.js';

const report = (error: unknown): void => console.error(`Cinema: ${String(error)}`);

export default defineProgram({
  start: async ({ host, windows }) => {
    // Real Linux runtime ALWAYS binds directly to live `yuzu-mediad` — zero silent mocks.
    const provider = createNativeMediaProvider(process.env, (msg) => report(msg));
    const session = createMoviesSession(provider);
    let main: ShownWindow | null = null;

    const show = (): void => {
      if (main) return main.focus();
      main = windows.open({
        render: (space) => (
          <CinemaApp
            window={space}
            session={session}
            createStreamFrameSource={createNativeStreamFrameSource}
          />
        ),
      });
      main.onClose(() => {
        main = null;
      });
    };

    const stopMenus = shareMenus(
      host.applicationMenu,
      () => cinemaMenus(session),
      [(cb) => session.subscribe(cb)],
      report,
    );

    return {
      open: () => show(),
      end: async () => {
        stopMenus();
        session.dispose();
      },
    };
  },
});
