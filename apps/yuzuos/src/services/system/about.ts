/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { readFileSync } from 'node:fs';
import { totalmem, userInfo } from 'node:os';
import type { ComputerKind, SystemAboutInfo } from '@kgx/desktop';
import type { Env } from '@kgx/yuzu-registry/node';

function readTrim(path: string): string | undefined {
  try {
    const text = readFileSync(path, 'utf8').trim();
    return text.length > 0 ? text : undefined;
  } catch {
    return undefined;
  }
}

const MACBOOK_LABELS: Readonly<Record<string, readonly [string, string]>> = {
  'MacBookPro14,1': ['MacBook Pro', '13-inch, 2017'],
  'MacBookPro14,2': ['MacBook Pro', '13-inch, 2017'],
  'MacBookPro14,3': ['MacBook Pro', '15-inch, 2017'],
  'MacBookPro15,1': ['MacBook Pro', '15-inch, 2018'],
  'MacBookPro15,2': ['MacBook Pro', '13-inch, 2018'],
  'MacBookPro15,4': ['MacBook Pro', '13-inch, 2019'],
  'MacBookPro16,1': ['MacBook Pro', '16-inch, 2019'],
  'MacBookPro16,2': ['MacBook Pro', '13-inch, 2020'],
};

function readCpuModel(): string {
  const cpuinfo = readTrim('/proc/cpuinfo');
  if (!cpuinfo) return 'Linux CPU';
  const match = /^model name\s*:\s*(.+)$/m.exec(cpuinfo);
  const raw = match?.[1]?.trim();
  if (!raw) return 'Linux CPU';
  return raw
    .replace(/\(R\)|\(TM\)|CPU\s+/g, '')
    .replace(/\s+@\s+[\d.]+GHz$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function readMemoryLabel(): string {
  const gb = Math.max(1, Math.round(totalmem() / 1024 ** 3));
  return `${gb} GB`;
}

function readDiskLabel(): string {
  const osRelease = readTrim('/etc/os-release');
  const pretty = /^PRETTY_NAME="?([^"\n]+)"?/m.exec(osRelease ?? '')?.[1];
  return pretty ? `${pretty} Root` : 'YuzuOS';
}

function readUserDisplayName(env: Env): string | undefined {
  try {
    const login = userInfo().username;
    const passwd = readTrim('/etc/passwd');
    if (passwd) {
      for (const line of passwd.split('\n')) {
        const parts = line.split(':');
        if (parts[0] === login) {
          const gecos = parts[4]?.split(',')[0]?.trim();
          if (gecos) return gecos;
          break;
        }
      }
    }
    return login;
  } catch {
    return env.USER;
  }
}

/** The kinds of chassis of SMBIOS (DSP0134, 7.4.1), as far as they look different here. */
const CHASSIS: Readonly<Record<ComputerKind, readonly number[]>> = {
  laptop: [8, 9, 10, 11, 14, 30, 31, 32],
  'all-in-one': [13],
  tower: [3, 4, 5, 6, 7, 15, 17, 23, 24, 25, 28, 29],
  mini: [16, 33, 34, 35, 36],
};
const KINDS: readonly ComputerKind[] = ['laptop', 'all-in-one', 'tower', 'mini'];

/** What the computer looks like, by the number in its firmware. */
export const kindOfChassis = (type: string | undefined): ComputerKind | undefined =>
  KINDS.find((kind) => CHASSIS[kind].includes(Number(type)));

/** Collects real Linux DMI, CPU, RAM, and user metadata for About This Computer and Yuzu menu. */
export function readSystemAbout(env: Env): SystemAboutInfo {
  const vendor = readTrim('/sys/class/dmi/id/sys_vendor');
  const product = readTrim('/sys/class/dmi/id/product_name');
  const family = readTrim('/sys/class/dmi/id/product_family');
  const serial = readTrim('/sys/class/dmi/id/product_serial');
  const mapped = product ? MACBOOK_LABELS[product] : undefined;

  const model =
    mapped?.[0] ??
    (product && product.toLowerCase().includes('macbookpro')
      ? 'MacBook Pro'
      : product && product.toLowerCase().includes('macbookair')
        ? 'MacBook Air'
        : product || family);
  const subtitle =
    mapped?.[1] ??
    (vendor && product && !product.toLowerCase().includes(vendor.toLowerCase())
      ? `${vendor} ${product}`
      : product && product !== model
        ? product
        : undefined);
  const userName = readUserDisplayName(env);

  const kind = kindOfChassis(readTrim('/sys/class/dmi/id/chassis_type'));
  return {
    ...(model ? { model } : {}),
    ...(kind ? { kind } : {}),
    ...(subtitle ? { subtitle } : {}),
    chip: readCpuModel(),
    memory: readMemoryLabel(),
    disk: readDiskLabel(),
    ...(serial && serial !== 'To Be Filled By O.E.M.' ? { serial } : {}),
    osVersion: '0.1.0-alpha.0',
    ...(userName ? { userName } : {}),
  };
}
