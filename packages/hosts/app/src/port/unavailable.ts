/* SPDX-License-Identifier: Apache-2.0. */
import type { PlatformInfo } from '../platform.js';
import {
  UnsupportedError,
  type AppearanceService,
  type ClipboardService,
  type DialogService,
  type NotificationService,
  type SecureStorageService,
  type ServiceName,
  type WindowService,
} from './services.js';
import type { InstanceService, LaunchService, LifecycleService } from './lifecycle.js';
import type { ApplicationMenuService, PowerService, TrayService } from './shell.js';

// Services an engine cannot provide. Every call fails with UnsupportedError naming the service,
// the OS, the engine and the reason; adapters use these instead of methods that do nothing.

function failures(service: ServiceName, platform: PlatformInfo, reason: string) {
  const error = () => new UnsupportedError(service, platform.os, platform.engine, reason);
  return {
    support: { supported: false, reason } as const,
    reject: (): Promise<never> => Promise.reject(error()),
    throws: (): never => {
      throw error();
    },
  };
}

export function unavailableWindow(platform: PlatformInfo, reason: string): WindowService {
  const { support, reject } = failures('window', platform, reason);
  return {
    support,
    setTitle: reject,
    activate: reject,
    minimize: reject,
    zoom: reject,
    toggleFullscreen: reject,
    state: reject,
  };
}

export function unavailableClipboard(platform: PlatformInfo, reason: string): ClipboardService {
  const { support, reject } = failures('clipboard', platform, reason);
  return { support, readText: reject, writeText: reject };
}

export function unavailableNotifications(
  platform: PlatformInfo,
  reason: string,
): NotificationService {
  const { support, reject, throws } = failures('notifications', platform, reason);
  return { support, notify: reject, dismiss: reject, onResponse: throws };
}

export function unavailableDialogs(platform: PlatformInfo, reason: string): DialogService {
  const { support, reject } = failures('dialogs', platform, reason);
  return { support, openPaths: reject, savePath: reject };
}

export function unavailableSecureStorage(
  platform: PlatformInfo,
  reason: string,
): SecureStorageService {
  const { support, reject } = failures('secureStorage', platform, reason);
  return { support, get: reject, set: reject, delete: reject };
}

export function unavailableAppearance(platform: PlatformInfo, reason: string): AppearanceService {
  const { support, reject, throws } = failures('appearance', platform, reason);
  return { support, colorScheme: reject, onChange: throws };
}

export function unavailableLifecycle(platform: PlatformInfo, reason: string): LifecycleService {
  const { support, reject, throws } = failures('lifecycle', platform, reason);
  return { support, quit: reject, onBeforeQuit: throws };
}

export function unavailableInstance(platform: PlatformInfo, reason: string): InstanceService {
  const { support, reject, throws } = failures('instance', platform, reason);
  return { support, requestLock: reject, onSecondLaunch: throws };
}

export function unavailableLaunch(platform: PlatformInfo, reason: string): LaunchService {
  const { support, throws } = failures('launch', platform, reason);
  return { support, onOpen: throws };
}

export function unavailableApplicationMenu(
  platform: PlatformInfo,
  reason: string,
): ApplicationMenuService {
  const { support, reject, throws } = failures('applicationMenu', platform, reason);
  return { support, set: reject, onSelect: throws };
}

export function unavailableTray(platform: PlatformInfo, reason: string): TrayService {
  const { support, reject, throws } = failures('tray', platform, reason);
  return { support, set: reject, remove: reject, onSelect: throws, onClick: throws };
}

export function unavailablePower(platform: PlatformInfo, reason: string): PowerService {
  const { support, reject, throws } = failures('power', platform, reason);
  return { support, onBattery: reject, idleSeconds: reject, onChange: throws };
}
