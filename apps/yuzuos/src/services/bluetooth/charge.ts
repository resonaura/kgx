/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Charge } from '@kgx/shell';

export const POWER = '/sys/class/power_supply';

/** What a driver says that knows only steps, such as that of many controllers. */
const STEPS: Readonly<Record<string, number>> = {
  critical: 5,
  low: 20,
  normal: 55,
  high: 80,
  full: 100,
};

const line = async (path: string): Promise<string> => {
  try {
    return (await readFile(path, 'utf8')).trim();
  } catch {
    // A driver has only some of these files, and a device can go away while they are read.
    return '';
  }
};

async function chargeIn(folder: string): Promise<readonly [string, Charge] | undefined> {
  if ((await line(join(folder, 'scope'))) !== 'Device') return undefined;
  const events = await line(join(folder, 'device', 'uevent'));
  const address = /^HID_UNIQ=([0-9a-f:]{17})$/im.exec(events)?.[1]?.toLowerCase();
  if (address === undefined) return undefined;
  const [exact, step, status] = await Promise.all([
    line(join(folder, 'capacity')),
    line(join(folder, 'capacity_level')),
    line(join(folder, 'status')),
  ]);
  const level = exact === '' ? STEPS[step.toLowerCase()] : Number(exact);
  if (level === undefined || !Number.isFinite(level)) return undefined;
  return [address, { level, ...(status === 'Charging' ? { charging: true } : {}) }];
}

/** The charge of devices that the kernel itself speaks with, by their address. */
export async function kernelCharges(root = POWER): Promise<ReadonlyMap<string, Charge>> {
  let names: readonly string[];
  try {
    names = await readdir(root);
  } catch {
    // Not every computer has this folder.
    return new Map();
  }
  const found = await Promise.all(names.map((name) => chargeIn(join(root, name))));
  return new Map(found.filter((entry) => entry !== undefined));
}
