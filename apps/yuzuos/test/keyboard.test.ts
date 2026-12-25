/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hasCommandKeyboard, keyboardOf } from '../src/services/keyboard.js';

const device = (vendor: string, handlers: string, events: string): string =>
  [
    `I: Bus=0003 Vendor=${vendor} Product=0250 Version=0111`,
    'N: Name="A device"',
    `H: Handlers=${handlers}`,
    `B: EV=${events}`,
  ].join('\n');
const OTHER = device('046d', 'sysrq kbd event3 leds', '120013');
const COMMAND = device('05ac', 'sysrq kbd event5 leds', '120013');
const BUTTONS = device('05ac', 'kbd event7', '3');

let home: string;
beforeAll(async () => {
  home = await mkdtemp(join(tmpdir(), 'yz-keys-'));
  await writeFile(join(home, 'other'), [BUTTONS, OTHER].join('\n\n'));
  await writeFile(join(home, 'command'), [OTHER, COMMAND].join('\n\n'));
});
afterAll(() => rm(home, { recursive: true, force: true }));

describe('the keyboard of a person', () => {
  it('has a command key when one that is plugged in has', () => {
    expect(hasCommandKeyboard([OTHER, COMMAND].join('\n\n'))).toBe(true);
    expect(hasCommandKeyboard([OTHER, BUTTONS].join('\n\n'))).toBe(false);
    expect(hasCommandKeyboard('')).toBe(false);
  });

  it('counts as one with a command key where Toshy turns the keys around', async () => {
    const env = { HOME: home };
    expect(await keyboardOf(env, join(home, 'none'))).toBe('control');
    expect(await keyboardOf(env, join(home, 'other'))).toBe('control');
    expect(await keyboardOf(env, join(home, 'command'))).toBe('command');
    await mkdir(join(home, '.config/toshy'), { recursive: true });
    await writeFile(join(home, '.config/toshy/toshy_config.py'), '');
    expect(await keyboardOf(env, join(home, 'other'))).toBe('command');
  });
});
