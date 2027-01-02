/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { spawn } from 'node:child_process';

export interface MacTrustSnapshot {
  readonly backend: 'macos-event-tap' | 'macos-quartz';
  readonly capturesKeyboard: boolean;
  readonly capturesGestures: boolean;
  readonly permissionRequired: boolean;
}

export interface MacTrustHelper {
  readonly isTrustedNow: () => boolean;
  readonly readSnapshot: () => MacTrustSnapshot;
  readonly promptPermissions: () => boolean;
}

/**
 * macOS TCC Accessibility & Input Monitoring trust bridge.
 * Calls `AXIsProcessTrustedWithOptions({ kAXTrustedCheckOptionPrompt: true })` and
 * `CGRequestListenEventAccess()` so macOS pops up its native permission dialog and automatically
 * adds the app bundle into Privacy & Security with a toggle switch.
 */
export function createMacTrustHelper(koffi: typeof import('koffi')): MacTrustHelper {
  const cg = koffi.load('/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics');
  const cf = koffi.load('/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation');
  const appServices = koffi.load(
    '/System/Library/Frameworks/ApplicationServices.framework/ApplicationServices',
  );

  const axIsTrusted = appServices.func('bool AXIsProcessTrusted(void)');
  const axTrustedWithOptions = appServices.func('bool AXIsProcessTrustedWithOptions(void *)');
  const promptKey = koffi.decode(appServices.symbol('kAXTrustedCheckOptionPrompt'), 'void *');
  const cfTrue = koffi.decode(cf.symbol('kCFBooleanTrue'), 'void *');
  const dictCreate = cf.func(
    'void *CFDictionaryCreate(void *, void **, void **, intptr, void *, void *)',
  );
  const cfRelease = cf.func('void CFRelease(void *)');
  const keyCbs = cf.symbol('kCFTypeDictionaryKeyCallBacks');
  const valCbs = cf.symbol('kCFTypeDictionaryValueCallBacks');
  const cgPreflightListen = cg.func('bool CGPreflightListenEventAccess(void)');
  const cgRequestListen = cg.func('bool CGRequestListenEventAccess(void)');
  const cgPreflightPost = cg.func('bool CGPreflightPostEventAccess(void)');
  const cgRequestPost = cg.func('bool CGRequestPostEventAccess(void)');

  const isTrustedNow = (): boolean => Boolean(axIsTrusted());

  const readSnapshot = (): MacTrustSnapshot => {
    const trusted = isTrustedNow();
    return {
      backend: trusted ? 'macos-event-tap' : 'macos-quartz',
      capturesKeyboard: trusted,
      capturesGestures: trusted,
      permissionRequired: !trusted,
    };
  };

  const promptPermissions = (): boolean => {
    let ok = false;
    try {
      const keysBuf = koffi.alloc('void *', 1);
      const valsBuf = koffi.alloc('void *', 1);
      try {
        koffi.encode(keysBuf, 'void *', promptKey);
        koffi.encode(valsBuf, 'void *', cfTrue);
        const dict = dictCreate(null, keysBuf, valsBuf, 1, keyCbs, valCbs);
        try {
          ok = Boolean(axTrustedWithOptions(dict));
        } finally {
          if (dict) cfRelease(dict);
        }
      } finally {
        koffi.free(keysBuf);
        koffi.free(valsBuf);
      }
      if (!cgPreflightListen()) cgRequestListen();
      if (!cgPreflightPost()) cgRequestPost();
    } catch {
      spawn(
        'open',
        ['x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility'],
        { detached: true, stdio: 'ignore' },
      ).unref();
    }
    return ok || isTrustedNow();
  };

  return { isTrustedNow, readSnapshot, promptPermissions };
}

/** Opens macOS System Settings -> Privacy & Security -> Accessibility directly. */
export function openMacAccessibilitySettings(): void {
  if (process.platform !== 'darwin') return;
  spawn('open', ['x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility'], {
    detached: true,
    stdio: 'ignore',
  }).unref();
}
