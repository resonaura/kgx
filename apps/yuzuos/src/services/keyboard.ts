/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { KeyStyle } from '@kgx/ui';
import { orNothing, type Env } from '@kgx/yuzu-registry/node';

/** Vendors whose keyboards have a command key: by USB and by Bluetooth. */
const COMMAND_VENDORS = new Set(['05ac', '004c']);

/** True when an input device's EV bitmask includes both EV_KEY (0x2) and EV_REP (0x100000). */
const isRepeatingKeyboard = (device: string): boolean => {
  const hex = /^B: EV=([0-9a-f]+)/im.exec(device)?.[1];
  if (!hex) return false;
  const bits = Number.parseInt(hex, 16);
  return Number.isFinite(bits) && (bits & 0x100002) === 0x100002;
};

/** Generic non-Apple Bluetooth keyboards (e.g. Trust) spoof Broadcom/Apple 05ac:0220 for iOS. */
const isGenericSpoofedAppleBt = (device: string): boolean =>
  /^I:.*\bBus=0005\b.*\bVendor=05ac\b.*\bProduct=0220\b/im.test(device) &&
  !/^N: Name=".*(?:apple|magic|macbook|imac|\bmac\b).*"/im.test(device);

/** Whether a list as `/proc/bus/input/devices` has an Apple/Command keyboard (USB, BT, or SPI). */
export const hasCommandKeyboard = (devices: string): boolean =>
  devices.split(/\n\s*\n/).some((device) => {
    if (!/^H: Handlers=.*\bkbd\b/m.test(device) || !isRepeatingKeyboard(device)) return false;
    if (isGenericSpoofedAppleBt(device)) return false;
    const vendor = /^I:.*\bVendor=([0-9a-f]{4})/im.exec(device)?.[1]?.toLowerCase();
    if (vendor !== undefined && COMMAND_VENDORS.has(vendor)) return true;
    // MacBook Pro/Air internal SPI keyboards report Vendor=0000 with Apple SPI name/sysfs.
    return (
      /^N: Name=".*Apple.*Keyboard.*"/im.test(device) ||
      /^S: Sysfs=.*\/spi-APP[0-9a-f]{4}:/im.test(device)
    );
  });

/** Whether Linux DMI identifies this machine as an Apple MacBook / Apple computer. */
export const isAppleDmi = (
  sysVendor: string | undefined,
  productName: string | undefined,
): boolean => {
  const vendor = (sysVendor ?? '').trim().toLowerCase();
  const product = (productName ?? '').trim().toLowerCase();
  return vendor.includes('apple') && (product.includes('macbook') || product.includes('mac'));
};

/**
 * How this person's keyboard is: with a command key on MacBooks / Apple keyboards, or when Toshy
 * is installed. When `command` is active, the compositor translates Command editing chords to Ctrl
 * for third-party Linux apps while KGX apps take Command natively.
 */
export async function keyboardOf(
  env: Env,
  devices = '/proc/bus/input/devices',
  dmiDir = '/sys/class/dmi/id',
): Promise<KeyStyle> {
  const config = env.XDG_CONFIG_HOME || join(env.HOME ?? '/', '.config');
  const [toshy, list, sysVendor, productName] = await Promise.all([
    orNothing(readFile(join(config, 'toshy/toshy_config.py'))),
    orNothing(readFile(devices, 'utf8')),
    orNothing(readFile(join(dmiDir, 'sys_vendor'), 'utf8')),
    orNothing(readFile(join(dmiDir, 'product_name'), 'utf8')),
  ]);
  return toshy !== undefined || hasCommandKeyboard(list ?? '') || isAppleDmi(sysVendor, productName)
    ? 'command'
    : 'control';
}
