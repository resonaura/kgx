/* SPDX-License-Identifier: Apache-2.0. */
import type { PlatformInfo } from '../platform.js';
import type {
  AppearanceService,
  ClipboardService,
  ColorScheme,
  SecureStorageService,
} from '../port/services.js';
import {
  unavailableAppearance,
  unavailableClipboard,
  unavailableSecureStorage,
} from '../port/unavailable.js';
import type { MobileAppearance, MobileClipboard, MobileSecureStore } from './modules.js';
import { identity } from './identity.js';
import { serialQueue } from './queue.js';

export function mobileClipboard(
  api: MobileClipboard | undefined,
  platform: PlatformInfo,
  live: () => void,
): ClipboardService {
  if (
    typeof api?.hasStringAsync !== 'function' ||
    typeof api.getStringAsync !== 'function' ||
    typeof api.setStringAsync !== 'function'
  )
    return unavailableClipboard(platform, 'pass the complete expo-clipboard module');
  return {
    support: { supported: true },
    async readText() {
      live();
      const present = await api.hasStringAsync();
      live();
      if (!present) return null;
      const value = await api.getStringAsync();
      live();
      return value;
    },
    async writeText(text) {
      live();
      if (!(await api.setStringAsync(text)))
        throw new Error('Mobile clipboard did not accept the text.');
      live();
    },
  };
}

export async function mobileSecureStorage(
  api: MobileSecureStore | undefined,
  appId: string,
  platform: PlatformInfo,
  live: () => void,
): Promise<SecureStorageService> {
  if (
    typeof api?.isAvailableAsync !== 'function' ||
    typeof api.getItemAsync !== 'function' ||
    typeof api.setItemAsync !== 'function' ||
    typeof api.deleteItemAsync !== 'function'
  )
    return unavailableSecureStorage(platform, 'pass the complete expo-secure-store module');
  if (!(await api.isAvailableAsync()))
    return unavailableSecureStorage(platform, 'Expo SecureStore is unavailable on this device');
  const key = (account: string) => `kgx.${identity(appId)}.${identity(account)}`;
  const options = { keychainService: appId };
  const serial = serialQueue();
  return {
    support: { supported: true },
    get: (account) =>
      serial(account, async () => {
        live();
        return api.getItemAsync(key(account), options);
      }),
    set: (account, secret) =>
      serial(account, async () => {
        live();
        await api.setItemAsync(key(account), secret, options);
      }),
    delete: (account) =>
      serial(account, async () => {
        live();
        if ((await api.getItemAsync(key(account), options)) === null) return false;
        live();
        await api.deleteItemAsync(key(account), options);
        return true;
      }),
  };
}

export function mobileAppearance(
  api: MobileAppearance | undefined,
  platform: PlatformInfo,
  live: () => void,
): { service: AppearanceService; dispose(): void } {
  const listeners = new Set<(scheme: ColorScheme) => void>();
  let subscription: { remove(): void } | undefined;
  const dispose = () => {
    subscription?.remove();
    subscription = undefined;
    listeners.clear();
  };
  if (typeof api?.getColorScheme !== 'function' || typeof api.addChangeListener !== 'function')
    return { service: unavailableAppearance(platform, 'pass React Native Appearance'), dispose };
  return {
    dispose,
    service: {
      support: { supported: true },
      async colorScheme() {
        live();
        const scheme = api.getColorScheme();
        if (scheme !== 'light' && scheme !== 'dark')
          throw new Error('React Native did not report a color scheme.');
        return scheme;
      },
      onChange(listener) {
        live();
        subscription ??= api.addChangeListener(({ colorScheme }) => {
          if (colorScheme !== 'light' && colorScheme !== 'dark') return;
          for (const receive of listeners) receive(colorScheme);
        });
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
          if (!listeners.size) {
            subscription?.remove();
            subscription = undefined;
          }
        };
      },
    },
  };
}
