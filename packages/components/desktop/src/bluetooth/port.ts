/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { DeviceSetting } from '@kgx/shell';

/** What a host can do with devices besides connecting those that it knows. */
export interface BluetoothMore {
  /** Looks for devices and lets others find this computer, until what it returns is called. */
  readonly search: () => () => void;
  readonly pair: (id: string) => Promise<void>;
  readonly forget: (id: string) => Promise<void>;
  readonly rename: (id: string, name: string) => Promise<void>;
  /** Answers what a device asked before pairing. */
  readonly answer: (yes: boolean, code?: string) => void;
  /** Sets one of the settings that the device told of. */
  readonly change: (id: string, setting: string, value: DeviceSetting['value']) => void;
}

/** The settings with a name in the system. A device may tell of others, which are not shown. */
export const DEVICE_SETTINGS = [
  'listening',
  'ambientLevel',
  'adaptiveLevel',
  'voiceFocus',
  'conversation',
  'personalVolume',
  'oneBud',
  'allowOff',
  'earDetection',
  'pressLeft',
  'pressRight',
  'pressSpeed',
  'holdTime',
  'volumeSwipe',
  'swipeTime',
  'crownReversed',
  'microphone',
  'chimeVolume',
  'caseSounds',
  'caseVolume',
  'sleepDetection',
  'autoConnect',
] as const;
export type DeviceSettingId = (typeof DEVICE_SETTINGS)[number];

/** The longest name that a Bluetooth device can have, in bytes. */
export const NAME_BYTES = 248;
export const nameFits = (name: string): boolean =>
  name.trim() !== '' && new TextEncoder().encode(name).length <= NAME_BYTES;

/** A device asks for a code of digits, or an old one for up to sixteen signs. */
export const codeFits = (code: string): boolean => code.length > 0 && code.length <= 16;
