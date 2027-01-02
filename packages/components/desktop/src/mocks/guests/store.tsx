/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { PrivacyPort } from '../../privacy/ports.js';
import {
  AppStoreApp,
  AppStoreSession,
  createMockCompatProvider,
  createMockStoreProvider,
  type MockStoreBundle,
  type SoftwareUpdatePort,
} from '../../programs/app-store/index.js';
import { useShell } from '../../view/context.js';
import { useProgramWindow, type Props } from '../window.js';

let sharedBundle: MockStoreBundle | null = null;
let sharedSession: AppStoreSession | null = null;

/** Shared Browser Testbench `MockStoreProvider` + `SoftwareUpdatePort` bundle. */
export function testbenchStoreBundle(): MockStoreBundle {
  if (!sharedBundle) {
    sharedBundle = createMockStoreProvider();
  }
  return sharedBundle;
}

export function testbenchSoftwareUpdates(): SoftwareUpdatePort {
  return testbenchStoreBundle().softwareUpdates;
}

export function testbenchAppStoreSession(options?: {
  readonly privacy?: PrivacyPort;
  readonly openSettingsPage?: (page: string) => void;
  readonly openApp?: (appId: string) => void;
}): AppStoreSession {
  if (!sharedSession) {
    const bundle = testbenchStoreBundle();
    const compat = createMockCompatProvider(options?.privacy ? { privacy: options.privacy } : {});
    sharedSession = new AppStoreSession({
      store: {
        ...bundle.store,
        openApp: async (appId) => {
          options?.openApp?.(appId);
          await bundle.store.openApp(appId);
        },
      },
      compat,
      ...(options?.privacy ? { privacy: options.privacy } : {}),
      copy: (text) => {
        try {
          void navigator.clipboard?.writeText(text);
        } catch {
          // Clipboard blocked in restricted browser contexts.
        }
      },
      ...(options?.openSettingsPage ? { openSettingsPage: options.openSettingsPage } : {}),
    });
  }
  return sharedSession;
}

export const AppStoreView = React.memo(function AppStoreView({
  session,
  onOpenSettingsPage,
  ...props
}: Props & {
  readonly session?: AppStoreSession;
  readonly onOpenSettingsPage?: (page: string) => void;
}): React.ReactElement {
  const shell = useShell();
  const active = React.useMemo(
    () =>
      session ??
      testbenchAppStoreSession({
        privacy: shell.ports.privacy,
        openApp: (id) => shell.open(id),
        openSettingsPage: (target) => {
          onOpenSettingsPage?.(target);
          shell.open('settings');
        },
      }),
    [session, shell, onOpenSettingsPage],
  );
  return <AppStoreApp window={useProgramWindow(props)} session={active} />;
});
