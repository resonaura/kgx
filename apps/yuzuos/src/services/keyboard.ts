/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { KeyStyle } from '@kgx/ui';
import { orNothing, type Env } from '@kgx/yuzu-registry/node';

/** Vendors whose keyboards have a command key: by USB and by Bluetooth. */
const COMMAND_VENDORS = new Set(['05ac', '004c']);

/** Whether a list as `/proc/bus/input/devices` has a keyboard of these vendors. */
export const hasCommandKeyboard = (devices: string): boolean =>
  devices.split(/\n\s*\n/).some((device) => {
    const vendor = /^I:.*\bVendor=([0-9a-f]{4})/im.exec(device)?.[1]?.toLowerCase();
    return (
      vendor !== undefined &&
      COMMAND_VENDORS.has(vendor) &&
      /^H: Handlers=.*\bkbd\b/m.test(device) &&
      // Remote buttons and lids say `kbd` too; only a keyboard repeats its keys.
      /^B: EV=120013\b/m.test(device)
    );
  });

/**
 * How this person's keyboard is: with a command key when it has one, or when Toshy is installed,
 * which turns the keys of other keyboards around. Then Command comes to programs as Ctrl, and
 * they take both.
 */
export async function keyboardOf(env: Env, devices = '/proc/bus/input/devices'): Promise<KeyStyle> {
  const config = env.XDG_CONFIG_HOME || join(env.HOME ?? '/', '.config');
  const [toshy, list] = await Promise.all([
    orNothing(readFile(join(config, 'toshy/toshy_config.py'))),
    orNothing(readFile(devices, 'utf8')),
  ]);
  return toshy !== undefined || hasCommandKeyboard(list ?? '') ? 'command' : 'control';
}
