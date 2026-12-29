/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { DeviceKind } from '@kgx/shell';

/**
 * What a device is by the numbers of its maker, from a table that comes with the system. Nothing
 * is asked of the network, so that nobody learns which devices a person has.
 */
export interface Model {
  readonly maker?: string;
  readonly model?: string;
  readonly kind?: DeviceKind;
}

type Entry = readonly [model: string, kind: DeviceKind];
interface Maker {
  readonly name: string;
  readonly models: Readonly<Record<number, Entry>>;
}

export const APPLE = 0x004c;
export const SONY = 0x054c;

/** By the number that the Bluetooth SIG gave (`bluetooth:`), or the USB one (`usb:`). */
const MAKERS: Readonly<Record<string, Maker>> = {
  'bluetooth:004c': {
    name: 'Apple',
    models: {
      0x2002: ['AirPods', 'earbuds'],
      0x200f: ['AirPods (2nd generation)', 'earbuds'],
      0x2013: ['AirPods (3rd generation)', 'earbuds'],
      0x2019: ['AirPods 4', 'earbuds'],
      0x201b: ['AirPods 4 (ANC)', 'earbuds'],
      0x200e: ['AirPods Pro', 'earbuds'],
      0x2014: ['AirPods Pro 2', 'earbuds'],
      0x2024: ['AirPods Pro 2 (USB-C)', 'earbuds'],
      0x200a: ['AirPods Max', 'headphones'],
      0x201f: ['AirPods Max (USB-C)', 'headphones'],
    },
  },
  'usb:045e': {
    name: 'Microsoft',
    models: {
      0x02e0: ['Xbox One Controller', 'gamepad'],
      0x02fd: ['Xbox One Controller', 'gamepad'],
      0x0b05: ['Xbox Elite Controller Series 2', 'gamepad'],
      0x0b13: ['Xbox Wireless Controller', 'gamepad'],
      0x0b20: ['Xbox One Controller', 'gamepad'],
      0x0b22: ['Xbox Elite Controller Series 2', 'gamepad'],
    },
  },
  'usb:054c': {
    name: 'Sony',
    models: {
      0x05c4: ['DualShock 4', 'gamepad'],
      0x09cc: ['DualShock 4', 'gamepad'],
      0x0ce6: ['DualSense', 'gamepad'],
      0x0df2: ['DualSense Edge', 'gamepad'],
    },
  },
  'usb:057e': {
    name: 'Nintendo',
    models: {
      0x2006: ['Joy-Con (L)', 'gamepad'],
      0x2007: ['Joy-Con (R)', 'gamepad'],
      0x2009: ['Switch Pro Controller', 'gamepad'],
    },
  },
  'usb:046d': { name: 'Logitech', models: {} },
};

export interface Numbers {
  readonly source: 'bluetooth' | 'usb';
  readonly vendor: number;
  readonly product: number;
}

/** What BlueZ writes as `usb:v045Ep0B13d0509`. */
export function numbersOf(modalias: string): Numbers | undefined {
  const found = /^(bluetooth|usb):v([0-9A-F]{4})p([0-9A-F]{4})/i.exec(modalias);
  if (!found) return undefined;
  const [, source = '', vendor = '', product = ''] = found;
  return {
    source: source.toLowerCase() === 'usb' ? 'usb' : 'bluetooth',
    vendor: Number.parseInt(vendor, 16),
    product: Number.parseInt(product, 16),
  };
}

export function modelOf(modalias: string): Model {
  const numbers = numbersOf(modalias);
  if (!numbers) return {};
  const maker = MAKERS[`${numbers.source}:${numbers.vendor.toString(16).padStart(4, '0')}`];
  if (!maker) return {};
  const [model, kind] = maker.models[numbers.product] ?? [];
  return { maker: maker.name, ...(model && kind ? { model, kind } : {}) };
}

/** The major and minor class of a Bluetooth device, where its icon says too little. */
const AUDIO_CLASS = 0x04;
const MINOR: Readonly<Record<number, DeviceKind>> = {
  0x01: 'headphones',
  0x05: 'speaker',
  0x06: 'headphones',
  0x07: 'speaker',
  0x0a: 'speaker',
};

const ICONS: Readonly<Record<string, DeviceKind>> = {
  'audio-headset': 'headphones',
  'audio-headphones': 'headphones',
  'input-keyboard': 'keyboard',
  'input-mouse': 'mouse',
  'input-tablet': 'trackpad',
  'input-gaming': 'gamepad',
  phone: 'phone',
  computer: 'computer',
};

/** What a device is, by the name of its icon and its class. */
export function kindOf(icon: string, deviceClass = 0): DeviceKind {
  const named = ICONS[icon];
  if (named) return named;
  if (((deviceClass >> 8) & 0x1f) === AUDIO_CLASS)
    return MINOR[(deviceClass >> 2) & 0x3f] ?? 'audio';
  return icon.startsWith('audio-') ? 'audio' : 'other';
}
