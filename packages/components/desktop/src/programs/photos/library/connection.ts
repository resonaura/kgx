/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { AppleProblem } from '../../sync/index.js';
import type { PhotoCacheStats } from '../cache.js';

export interface ImmichConnectionState {
  readonly connected: boolean;
  readonly serverUrl: string;
  readonly version?: string;
  readonly assetCount: number;
  readonly lastSyncAt?: number;
  readonly error?: string;
}

export interface ICloudConnectionState {
  readonly connected: boolean;
  readonly accountName: string;
  readonly assetCount: number;
  readonly lastSyncAt?: number;
  readonly problem?: AppleProblem;
}

export interface AccountsState {
  readonly hydrating?: boolean;
  readonly syncing: boolean;
  readonly immich: ImmichConnectionState;
  readonly icloud: ICloudConnectionState;
  readonly cacheStats?: PhotoCacheStats | null;
}

export const NO_ACCOUNTS: AccountsState = {
  syncing: false,
  immich: { connected: false, serverUrl: '', assetCount: 0 },
  icloud: { connected: false, accountName: '', assetCount: 0 },
};
