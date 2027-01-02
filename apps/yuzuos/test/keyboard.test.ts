/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hasCommandKeyboard, isAppleDmi, keyboardOf } from '../src/services/keyboard.js';

const device = (vendor: string, handlers: string, events: string): string =>
  [
    `I: Bus=0003 Vendor=${vendor} Product=0250 Version=0111`,
    'N: Name="A device"',
    `H: Handlers=${handlers}`,
    `B: EV=${events}`,
  ].join('\n');
const OTHER = device('046d', 'sysrq kbd event3 leds', '120013');
const COMMAND = device('05ac', 'sysrq kbd event5 leds', '120013');
const APPLE_SPI = [
  'I: Bus=001c Vendor=0000 Product=0000 Version=0000',
  'N: Name="Apple SPI Keyboard"',
  'S: Sysfs=/devices/pci0000:00/spi-APP000D:00/input/input232',
  'H: Handlers=sysrq kbd leds event4',
  'B: EV=120003',
].join('\n');
const BUTTONS = device('05ac', 'kbd event7', '3');
const SPOOFED_BT = [
  'I: Bus=0005 Vendor=05ac Product=0220 Version=0001',
  'N: Name="Trust Bluetooth Keyboard"',
  'H: Handlers=sysrq kbd event15 leds',
  'B: EV=120013',
].join('\n');

let home: string;
beforeAll(async () => {
  home = await mkdtemp(join(tmpdir(), 'yz-keys-'));
  await writeFile(join(home, 'other'), [BUTTONS, OTHER].join('\n\n'));
  await writeFile(join(home, 'command'), [OTHER, COMMAND].join('\n\n'));
  await writeFile(join(home, 'spi'), [OTHER, APPLE_SPI].join('\n\n'));
  await mkdir(join(home, 'dmi-mac'), { recursive: true });
  await writeFile(join(home, 'dmi-mac/sys_vendor'), 'Apple Inc.\n');
  await writeFile(join(home, 'dmi-mac/product_name'), 'MacBookPro14,1\n');
});
afterAll(() => rm(home, { recursive: true, force: true }));

describe('the keyboard of a person', () => {
  it('has a command key when an Apple USB, Bluetooth, or SPI keyboard is present', () => {
    expect(hasCommandKeyboard([OTHER, COMMAND].join('\n\n'))).toBe(true);
    expect(hasCommandKeyboard([OTHER, APPLE_SPI].join('\n\n'))).toBe(true);
    expect(hasCommandKeyboard([OTHER, BUTTONS].join('\n\n'))).toBe(false);
    expect(hasCommandKeyboard([OTHER, SPOOFED_BT].join('\n\n'))).toBe(false);
    expect(hasCommandKeyboard('')).toBe(false);
    expect(isAppleDmi('Apple Inc.\n', 'MacBookPro14,1\n')).toBe(true);
    expect(isAppleDmi('LENOVO', 'ThinkPad')).toBe(false);
  });

  it('counts as one with a command key on MacBooks or where Toshy is installed', async () => {
    const env = { HOME: home };
    const noDmi = join(home, 'no-dmi');
    expect(await keyboardOf(env, join(home, 'none'), noDmi)).toBe('control');
    expect(await keyboardOf(env, join(home, 'other'), noDmi)).toBe('control');
    expect(await keyboardOf(env, join(home, 'command'), noDmi)).toBe('command');
    expect(await keyboardOf(env, join(home, 'spi'), noDmi)).toBe('command');
    expect(await keyboardOf(env, join(home, 'other'), join(home, 'dmi-mac'))).toBe('command');
    await mkdir(join(home, '.config/toshy'), { recursive: true });
    await writeFile(join(home, '.config/toshy/toshy_config.py'), '');
    expect(await keyboardOf(env, join(home, 'other'), noDmi)).toBe('command');
  });
});
