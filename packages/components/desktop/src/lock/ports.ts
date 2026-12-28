/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Port } from '../core/ports.js';

export type Factor = 'password' | 'fingerprint' | 'face';
export interface Account {
  id: string;
  name: string;
  avatar?: string;
  color?: string;
  art?: {
    kind: 'emoji' | 'monogram' | 'photo' | 'animated';
    text: string;
    font: string;
    zoom: number;
    x: number;
    y: number;
  };
  hint?: string;
  shell?: string;
  demo?: boolean;
}
export interface UserProfileAdapter extends Port<Account> {
  update?(user: Account): void;
  list?(): Promise<readonly Account[]>;
}
export type Verdict =
  | { ok: true }
  | { ok: false; reason?: string; retryMs?: number; spoof?: boolean; unavailable?: boolean };
export interface LockAuthAdapter {
  verify(user: string, password: string, signal: AbortSignal): Promise<Verdict>;
  change?(current: string, next: string, hint: string): Promise<void>;
}
export interface BiometricAdapter {
  readonly factor: Exclude<Factor, 'password'>;
  readonly automatic: boolean;
  scan(signal: AbortSignal, feedback: (message: string, camera: boolean) => void): Promise<Verdict>;
}
export interface LockSurfaceAdapter {
  lock(): Promise<void>;
  unlock(): Promise<void>;
}
export type PowerCommand = 'sleep' | 'restart' | 'shut-down';
export interface SystemPowerAdapter {
  perform(action: PowerCommand): void;
}
export interface LockPlatform {
  readonly env: 'web' | 'native-wayland';
  readonly firstVisit: boolean;
  readonly passwordRequired?: boolean;
  readonly auth: LockAuthAdapter;
  readonly profile: UserProfileAdapter;
  readonly surface: LockSurfaceAdapter;
  readonly power: SystemPowerAdapter;
  biometrics(): readonly BiometricAdapter[];
  confirmed?(factor: Factor): void;
  securityEvent?(factor: Factor): void;
}
