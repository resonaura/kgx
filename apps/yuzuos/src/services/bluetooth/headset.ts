/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { DeviceCharge, DeviceSetting } from '@kgx/shell';

/** What headphones say of themselves in the language of their maker. */
export interface HeadsetState {
  readonly charge?: DeviceCharge;
  readonly settings: readonly DeviceSetting[];
  readonly version?: string;
  /** Whether both are worn, for those that notice. */
  readonly worn?: boolean;
  /** How much of the sound is to be left while the person speaks, from 0 to 1. */
  readonly talk?: number;
}

/** One language of a maker: it takes what comes, and says what to send. Nothing in it waits. */
export interface HeadsetTalk {
  readonly begin: () => void;
  readonly take: (bytes: Uint8Array) => void;
  readonly change: (setting: string, value: DeviceSetting['value']) => void;
}

export interface TalkHost {
  readonly send: (bytes: Uint8Array) => void;
  readonly update: (state: HeadsetState) => void;
}

/** Whether a setting can have this value. */
export function takes(setting: DeviceSetting, value: DeviceSetting['value']): boolean {
  switch (setting.kind) {
    case 'switch':
      return typeof value === 'boolean';
    case 'choice':
      return typeof value === 'string' && setting.options.includes(value);
    case 'level':
      return typeof value === 'number' && value >= setting.min && value <= setting.max;
  }
}
