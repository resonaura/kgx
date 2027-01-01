/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';

const exec = promisify(execFile);
/** AirDrop, Quick Share and LocalSend. */
export const PORTS = [8771, 8772, 53317] as const;
const TCP = PORTS.join(',');
/** The words are fixed, so that nothing from outside gets to an administrator. */
const RULES = [
  `ufw allow proto tcp to any port ${TCP} comment 'YuzuOS Nearby'`,
  "ufw allow proto udp to any port 53317 comment 'YuzuOS Nearby'",
  "ufw allow proto udp to any port 5353 comment 'YuzuOS mDNS'",
].join(' && ');

/** Whether the rules of `ufw` keep others out. */
export const blocks = (settings: string, rules: string): boolean =>
  /^ENABLED=yes$/m.test(settings) &&
  !rules
    .split('\n')
    .some((line) => line.startsWith('### tuple ### allow tcp ') && line.includes(` ${TCP} `));

/** A computer without that firewall has none of its files. */
export async function isBlocked(folder = '/etc/ufw'): Promise<boolean> {
  const read = (name: string): Promise<string> =>
    readFile(`${folder}/${name}`, 'utf8').catch(() => '');
  return blocks(await read('ufw.conf'), await read('user.rules'));
}

/** Asks for an administrator, and lets others in to these ports only. */
export async function openPorts(): Promise<void> {
  await exec('pkexec', ['sh', '-c', RULES]);
}
