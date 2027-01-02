/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  AppStoreApp,
  appStoreMenus,
  AppStoreSession,
  linkTo,
  STORE_APP_NAME,
} from '@kgx/desktop/programs';
import { defineProgram } from '@kgx/yuzu-host/program';
import { shareMenus } from '../../src/host/menus.js';
import { appIdOf } from '../../src/programs/names.js';
import { askPermission } from '../../src/services/privacy/ask.js';
import { createNativeCompatProvider } from '../../src/services/store/native-compat.js';
import { createNativeStoreProvider } from '../../src/services/store/native-store.js';

const report = (error: unknown): void => console.error(`${STORE_APP_NAME}: ${String(error)}`);

export default defineProgram({
  start: async ({ host, files }) => {
    // Real Linux runtime ALWAYS binds directly to live yuzu-stored, yuzu-compatd & yuzu-tccd — zero mocks.
    const store = createNativeStoreProvider({
      env: process.env,
      openApp: (id) => host.registry.open(id, []),
      report,
    });
    const compat = createNativeCompatProvider({
      env: process.env,
      pickLocalInstaller: async () => {
        const chosen = await host.dialogs.openPaths({
          files: true,
          directories: true,
          multiple: false,
          prompt: 'Select Windows Installer (.exe, .msi, or Folder)',
        });
        return chosen?.[0] ?? null;
      },
      report,
    });

    const session = new AppStoreSession({
      store,
      compat,
      privacy: {
        check: () => 'unknown',
        request: async (req) => {
          const allowed = await askPermission(
            req.service,
            { id: appIdOf('app-store'), name: STORE_APP_NAME },
            process.env,
            host.ipc,
          );
          return { authValue: allowed ? 'allowed' : 'denied' };
        },
      },
      copy: (text) => void host.clipboard.writeText(text).catch(report),
      openSettingsPage: (page) =>
        void host.registry.open(appIdOf('settings'), [linkTo('page', page)]).catch(report),
    });

    const handleFiles = (incoming: readonly string[]): void => {
      const exe = incoming.find((f) => /\.(exe|msi)$/i.test(f));
      if (exe) {
        session.setSection('installed');
        void session.launchWindowsInstaller({ path: exe });
      }
    };

    const stopMenus = shareMenus(
      host.applicationMenu,
      () => appStoreMenus(session),
      [session.state.subscribe],
      report,
    );

    if (files.length > 0) handleFiles(files);

    return {
      render: (space) => <AppStoreApp window={space} session={session} />,
      open: (opened) => handleFiles(opened),
      end: async () => {
        stopMenus();
        store.dispose();
        compat.dispose();
      },
    };
  },
});
