/* SPDX-License-Identifier: Apache-2.0. */
import { Appearance, Linking, Platform } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as SecureStore from 'expo-secure-store';
import * as FileSystem from 'expo-file-system';
import * as DocumentPicker from 'expo-document-picker';
import * as Notifications from 'expo-notifications';
import { createMobileAppHost } from '@kgx/app/mobile';
import { fileDialogs } from '@kgx/app';
import { appHostConformance } from '@kgx/app/testing';

/** Compiled against the installed SDK types. Runtime execution requires a native Expo app. */
export function createExpoHost() {
  return createMobileAppHost({
    appId: 'dev.kgx.mobile-probe',
    modules: {
      Platform,
      Appearance,
      Clipboard,
      SecureStore,
      FileSystem,
      DocumentPicker,
      Notifications,
      Linking,
    },
  });
}

/** Explicit native probe: call from the verification app, never during bundling/module loading. */
export async function checkExpoHost(): Promise<string[]> {
  const host = await createExpoHost();
  try {
    const files = fileDialogs(host);
    if (!files.openSupport.supported || !files.saveSupport.supported)
      throw new Error('Expo file APIs are unavailable.');
    const checks = appHostConformance({ create: () => host });
    for (const check of checks) await check.run();
    return checks.map((check) => check.name);
  } finally {
    host.dispose();
  }
}
