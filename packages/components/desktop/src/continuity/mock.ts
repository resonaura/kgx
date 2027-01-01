/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createValue } from '../core/value.js';
import {
  evaluateFocusFilter,
  INITIAL_CONTINUITY_STATE,
  INITIAL_FOCUS_STATE,
  type ContinuityPort,
  type ContinuityState,
  type FocusModeId,
  type FocusOrigin,
  type FocusPort,
  type FocusState,
} from './types.js';

const ANTI_LOOP_WINDOW_MS = 5_000;

export interface MockContinuityStack {
  readonly focus: FocusPort;
  readonly continuity: ContinuityPort;
  /** Simulates an inbound remote clipboard offer or Focus webhook in Browser Testbench only. */
  readonly simulateRemoteClipboardOffer: (peerName: string, text: string) => void;
  readonly simulateIosFocusWebhook: (mode: FocusModeId, active: boolean) => boolean;
}

/**
 * Browser-Testbench-ONLY Continuity & Focus provider.
 * NEVER instantiated in native Linux YuzuOS (guarded by `isNativeYuzuRuntime()`).
 */
export function createMockContinuityStack(): MockContinuityStack {
  const focusVal = createValue<FocusState>({
    ...INITIAL_FOCUS_STATE,
    webhookToken: 'demo-focus-token-9f4c2a1b8e7d6c5a',
    allowedApps: ['clock', 'calendar'],
    allowedContacts: ['Nadia Mercer', 'nadia@example.com'],
    contactSilenced: {
      'nadia@example.com': true,
      'daniil@icloud.com': false,
    },
  });

  const continuityVal = createValue<ContinuityState>({
    ...INITIAL_CONTINUITY_STATE,
    clipboard: {
      ...INITIAL_CONTINUITY_STATE.clipboard,
      rapportPort: 54_912,
      localMimes: ['text/plain;charset=utf-8'],
      activeRemotePeer: 'iPhone (Demo)',
    },
    identity: {
      ...INITIAL_CONTINUITY_STATE.identity,
      deviceId: 'YUZU-DEMO-4F8A9C12',
      deviceName: 'YuzuOS Testbench',
      rapportConfigured: true,
      importedFromMac: true,
      hasCertificate: true,
      hasKey: true,
      hasHardwareValidation: true,
      offlineKeyCount: 2,
      peerCount: 2,
      irkPrefix: '8a4f2c19',
    },
    health: {
      appleAuthd: true,
      continuityd: true,
      msgd: true,
    },
  });

  const applyFocus = (mode: FocusModeId, active: boolean, origin: FocusOrigin): boolean => {
    const now = Date.now();
    const cur = focusVal.state();
    const effective: FocusModeId = !active ? 'off' : mode === 'off' ? 'dnd' : mode;
    const elapsed = now - cur.updatedAtMs;
    if (
      (cur.active === active && cur.modeId === effective) ||
      (origin !== cur.origin && elapsed < ANTI_LOOP_WINDOW_MS)
    ) {
      focusVal.set((prev) => ({ ...prev, suppressedEchoes: prev.suppressedEchoes + 1 }));
      return false;
    }
    focusVal.set((prev) => ({
      ...prev,
      modeId: effective,
      active,
      updatedAtMs: now,
      origin,
    }));
    return true;
  };

  const focus: FocusPort = {
    state: focusVal.state,
    subscribe: focusVal.subscribe,
    setMode: (mode, active, origin = 'yuzu') => {
      const nextActive = active ?? mode !== 'off';
      applyFocus(mode, nextActive, origin);
    },
    configure: (patch) => {
      focusVal.set((prev) => ({
        ...prev,
        ...(patch.shareStatus !== undefined ? { shareStatus: patch.shareStatus } : {}),
        ...(patch.allowedApps !== undefined ? { allowedApps: [...patch.allowedApps] } : {}),
        ...(patch.allowedContacts !== undefined
          ? { allowedContacts: [...patch.allowedContacts] }
          : {}),
        ...(patch.outboundTrigger !== undefined ? { outboundTrigger: patch.outboundTrigger } : {}),
        ...(patch.btDeviceAddress !== undefined ? { btDeviceAddress: patch.btDeviceAddress } : {}),
        ...(patch.smtp !== undefined ? { smtp: patch.smtp } : {}),
        ...(patch.hausUrl !== undefined ? { hausUrl: patch.hausUrl } : {}),
        ...(patch.rotateToken
          ? { webhookToken: `demo-focus-token-${Math.random().toString(16).slice(2, 14)}` }
          : {}),
      }));
    },
    shouldAllowNotification: (appId, sender, critical) =>
      evaluateFocusFilter(focusVal.state(), appId, sender, critical),
  };

  const continuity: ContinuityPort = {
    state: continuityVal.state,
    subscribe: continuityVal.subscribe,
    setClipboardEnabled: (enabled) =>
      continuityVal.set((prev) => ({
        ...prev,
        clipboard: { ...prev.clipboard, enabled },
      })),
    importRapport: async (rapportJson, certificatePem, keyPem) => {
      JSON.parse(rapportJson);
      continuityVal.set((prev) => ({
        ...prev,
        identity: {
          ...prev.identity,
          rapportConfigured: true,
          importedFromMac: true,
          hasCertificate: prev.identity.hasCertificate || Boolean(certificatePem?.trim()),
          hasKey: prev.identity.hasKey || Boolean(keyPem?.trim()),
        },
      }));
    },
    importHardwareValidation: async (code) => {
      if (code.trim().length < 16) throw new Error('Hardware validation data is too short.');
      continuityVal.set((prev) => ({
        ...prev,
        identity: { ...prev.identity, hasHardwareValidation: true },
      }));
    },
    importOfflineKey: async () => {
      continuityVal.set((prev) => ({
        ...prev,
        identity: { ...prev.identity, offlineKeyCount: prev.identity.offlineKeyCount + 1 },
      }));
    },
    refresh: async () => undefined,
  };

  return {
    focus,
    continuity,
    simulateRemoteClipboardOffer: (peerName) => {
      continuityVal.set((prev) => ({
        ...prev,
        clipboard: {
          ...prev.clipboard,
          activeRemoteOffer: `demo-offer-${Date.now()}`,
          activeRemotePeer: peerName,
          pullsCompleted: prev.clipboard.pullsCompleted + 1,
        },
      }));
    },
    simulateIosFocusWebhook: (mode, active) => applyFocus(mode, active, 'ios'),
  };
}
