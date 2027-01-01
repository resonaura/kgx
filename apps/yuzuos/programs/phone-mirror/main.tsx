/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { PhoneMirrorApp, phoneMirrorMenus, PhoneMirrorSession } from '@kgx/desktop/programs';
import { defineProgram, type ShownWindow } from '@kgx/yuzu-host/program';
import { shareMenus } from '../../src/host/menus.js';
import { createNativeMirrorProvider } from '../../src/services/mirror/native-provider.js';

const report = (error: unknown): void => console.error(`Phone Mirror: ${String(error)}`);

export default defineProgram({
  start: async ({ host, windows }) => {
    // Real Linux runtime ALWAYS binds directly to live `yuzu-mirrord` — zero mock fallbacks.
    const provider = createNativeMirrorProvider(process.env, (msg) => report(msg));
    let main: ShownWindow | null = null;

    const session = new PhoneMirrorSession(provider, {
      readClipboard: () => host.clipboard.readText(),
      writeClipboard: (text) => host.clipboard.writeText(text),
    });

    const show = (): void => {
      if (main) return main.focus();
      main = windows.open({
        transparent: true,
        render: (space) => <PhoneMirrorApp window={space} session={session} />,
      });
      main.onClose(() => {
        main = null;
      });
    };

    const stopMenus = shareMenus(
      host.applicationMenu,
      () => phoneMirrorMenus(session),
      [(cb) => session.subscribe(cb), session.ui.subscribe],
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
