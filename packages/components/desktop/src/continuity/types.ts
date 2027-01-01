/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Port } from '../core/ports.js';
import type { NativeAppleAuthRpc } from '../programs/locator/native-apple.js';

export const FOCUS_MODES = ['off', 'dnd', 'work', 'sleep', 'personal'] as const;
export type FocusModeId = (typeof FOCUS_MODES)[number];
export type FocusOrigin = 'yuzu' | 'ios' | 'haus';
export type FocusOutboundTrigger = 'none' | 'bluetooth' | 'smtp_email' | 'self_message' | 'haus';

export interface FocusSmtpConfig {
  readonly host: string;
  readonly port: number;
  readonly from: string;
  readonly to: string;
  readonly username: string;
}

export interface FocusState {
  readonly modeId: FocusModeId;
  readonly active: boolean;
  readonly updatedAtMs: number;
  readonly origin: FocusOrigin;
  readonly shareStatus: boolean;
  readonly allowedApps: readonly string[];
  readonly allowedContacts: readonly string[];
  readonly outboundTrigger: FocusOutboundTrigger;
  readonly btDeviceAddress: string;
  readonly smtp: FocusSmtpConfig;
  readonly hausUrl: string;
  readonly webhookToken: string;
  readonly webhookPort: number;
  readonly suppressedEchoes: number;
  readonly contactSilenced: Readonly<Record<string, boolean>>;
}

export interface FocusConfigPatch {
  readonly shareStatus?: boolean;
  readonly allowedApps?: readonly string[];
  readonly allowedContacts?: readonly string[];
  readonly outboundTrigger?: FocusOutboundTrigger;
  readonly btDeviceAddress?: string;
  readonly smtp?: FocusSmtpConfig;
  readonly hausUrl?: string;
  readonly rotateToken?: boolean;
}

export interface FocusPort extends Port<FocusState> {
  readonly setMode: (mode: FocusModeId, active?: boolean, origin?: FocusOrigin) => void;
  readonly configure: (patch: FocusConfigPatch) => void;
  readonly shouldAllowNotification: (appId: string, sender?: string, critical?: boolean) => boolean;
}

export interface SharedClipboardState {
  readonly enabled: boolean;
  readonly rapportPort: number;
  readonly bleVersionBit: boolean;
  readonly localMimes: readonly string[];
  readonly activeRemoteOffer: string | null;
  readonly activeRemotePeer: string | null;
  readonly echoesSuppressed: number;
  readonly pullsCompleted: number;
  readonly broadcastsSent: number;
  readonly hausUrl: string | null;
}

export interface ContinuityIdentityState {
  readonly dataDir: string;
  readonly deviceId: string;
  readonly deviceName: string;
  readonly rapportConfigured: boolean;
  readonly importedFromMac: boolean;
  readonly hasCertificate: boolean;
  readonly hasKey: boolean;
  readonly hasHardwareValidation: boolean;
  readonly offlineKeyCount: number;
  readonly peerCount: number;
  readonly irkPrefix: string;
}

export interface ContinuityDaemonHealth {
  readonly appleAuthd: boolean;
  readonly continuityd: boolean;
  readonly msgd: boolean;
  readonly lastError?: string;
}

export interface ContinuityState {
  readonly clipboard: SharedClipboardState;
  readonly identity: ContinuityIdentityState;
  readonly health: ContinuityDaemonHealth;
}

export interface ContinuityPort extends Port<ContinuityState> {
  readonly setClipboardEnabled: (enabled: boolean) => void;
  readonly importRapport: (
    rapportJson: string,
    certificatePem?: string,
    keyPem?: string,
  ) => Promise<void>;
  readonly importHardwareValidation: (code: string) => Promise<void>;
  readonly importOfflineKey: (entry: {
    readonly id: string;
    readonly name: string;
    readonly form: 'luggage' | 'backpack' | 'wallet' | 'keys' | 'tag';
    readonly privateKeyB64: string;
  }) => Promise<void>;
  readonly refresh: () => Promise<void>;
  /** Direct native GSA auth RPC (present on Linux when `yuzu-apple-authd` is mounted). */
  readonly appleAuth?: NativeAppleAuthRpc;
}

export const FOCUS_MODE_META: Readonly<
  Record<
    FocusModeId,
    { readonly label: string; readonly icon: 'moon' | 'briefcase' | 'bed' | 'user' }
  >
> = {
  off: { label: 'Off', icon: 'moon' },
  dnd: { label: 'Do Not Disturb', icon: 'moon' },
  work: { label: 'Work', icon: 'briefcase' },
  sleep: { label: 'Sleep', icon: 'bed' },
  personal: { label: 'Personal', icon: 'user' },
};

export const INITIAL_FOCUS_STATE: FocusState = {
  modeId: 'off',
  active: false,
  updatedAtMs: 0,
  origin: 'yuzu',
  shareStatus: true,
  allowedApps: ['clock', 'com.kazumigx.yuzuos.clock'],
  allowedContacts: [],
  outboundTrigger: 'none',
  btDeviceAddress: '',
  smtp: { host: '', port: 587, from: '', to: '', username: '' },
  hausUrl: '',
  webhookToken: '',
  webhookPort: 8791,
  suppressedEchoes: 0,
  contactSilenced: {},
};

export const INITIAL_CONTINUITY_STATE: ContinuityState = {
  clipboard: {
    enabled: true,
    rapportPort: 0,
    bleVersionBit: false,
    localMimes: [],
    activeRemoteOffer: null,
    activeRemotePeer: null,
    echoesSuppressed: 0,
    pullsCompleted: 0,
    broadcastsSent: 0,
    hausUrl: null,
  },
  identity: {
    dataDir: '~/.local/share/yuzu-apple-authd',
    deviceId: '',
    deviceName: 'YuzuOS',
    rapportConfigured: false,
    importedFromMac: false,
    hasCertificate: false,
    hasKey: false,
    hasHardwareValidation: false,
    offlineKeyCount: 0,
    peerCount: 0,
    irkPrefix: '',
  },
  health: {
    appleAuthd: false,
    continuityd: false,
    msgd: false,
  },
};

export function evaluateFocusFilter(
  state: FocusState,
  appId: string,
  sender?: string,
  critical = false,
): boolean {
  if (!state.active || state.modeId === 'off' || critical) return true;
  const lowerApp = appId.toLowerCase();
  if (
    state.allowedApps.some(
      (a) => a.toLowerCase() === lowerApp || lowerApp.endsWith(`.${a.toLowerCase()}`),
    )
  ) {
    return true;
  }
  if (sender) {
    const norm = sender.trim().toLowerCase();
    if (norm && state.allowedContacts.some((c) => c.trim().toLowerCase() === norm)) return true;
  }
  return false;
}
