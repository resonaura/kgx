/* SPDX-License-Identifier: Apache-2.0 */

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { access } from 'node:fs/promises';
import { constants } from 'node:fs';
import { join } from 'node:path';
import { isIP, BlockList } from 'node:net';
import { hostname, networkInterfaces } from 'node:os';
import type { Discovery, ServiceRecord } from '@kgx/desktop';
const exec = promisify(execFile);
export type Run = (name: string, ...args: string[]) => Promise<string>;
export const run: Run = async (name, ...args) =>
  (
    await exec(name, args, {
      timeout: 9000,
      maxBuffer: 1024 * 1024,
      env: { ...process.env, LC_ALL: 'C' },
    })
  ).stdout.trim();
async function installed(tool: string) {
  for (const dir of (process.env.PATH ?? '').split(':')) {
    if (
      dir.startsWith('/') &&
      (await access(join(dir, tool), constants.X_OK).then(
        () => true,
        () => false,
      ))
    )
      return true;
  }
  return false;
}
const types: ServiceRecord['type'][] = ['_airplay._tcp', '_raop._tcp', '_googlecast._tcp'];
function decode(raw: string) {
  const bytes = Buffer.from(raw);
  const result: number[] = [];
  for (let i = 0; i < bytes.length; i++) {
    if (bytes[i] === 92 && i + 1 < bytes.length) {
      const digits = bytes.toString('ascii', i + 1, i + 4);
      if (/^\d{3}$/.test(digits)) {
        result.push(Number(digits));
        i += 3;
        continue;
      }
      i++;
    }
    result.push(bytes[i]);
  }
  return Buffer.from(result)
    .toString()
    .replace(/\p{Cc}/gu, '')
    .slice(0, 512);
}
export function avahi(lines: string, neighbors: string): ServiceRecord[] {
  const macs = new Map<string, string>();
  for (const row of neighbors.split('\n')) {
    const [, ip, mac] = /^(\S+).* lladdr ([\da-f:]+)/i.exec(row) ?? [];
    if (mac) macs.set(ip, mac);
  }
  const found: ServiceRecord[] = [];
  const localIps = new Set<string>(['127.0.0.1', '::1']);
  const localMacs = new Set<string>();
  const localHost = hostname().trim().toLowerCase().replace(/\.local\.?$/, '');
  const ranges = Object.values(networkInterfaces()).flatMap((rows) =>
    (rows ?? []).flatMap(({ address, cidr, internal, family, mac }) => {
      if (address) localIps.add(address.toLowerCase().split('%')[0] ?? address.toLowerCase());
      if (mac && mac !== '00:00:00:00:00:00') localMacs.add(mac.toLowerCase());
      if (!cidr || internal) return [];
      const type = family === 'IPv4' ? 'ipv4' : 'ipv6';
      const block = new BlockList();
      block.addSubnet(address, Number(cidr.split('/')[1]), type);
      const wantVersion = type === 'ipv4' ? 4 : 6;
      return [
        {
          cidr,
          contains: (ip: string) => isIP(ip) === wantVersion && block.check(ip, type),
        },
      ];
    }),
  );
  for (const row of lines.split('\n')) {
    const [mark, , family, name, kind, domain, host, address, port, ...data] = row.split(';');
    const type = types.find((t) => t === kind);
    if (
      mark !== '=' ||
      !type ||
      domain !== 'local' ||
      !isIP(address) ||
      !host ||
      !name ||
      !Number.isInteger(+port) ||
      +port < 1 ||
      +port > 65535
    )
      continue;
    if (family === 'IPv6' && /^fe[89ab]/i.test(address)) continue; // Scoped IPv6 needs an interface.
    // Never list this machine's own AirPlay / RAOP / Cast receiver as a remote cast target.
    const cleanHost = host.trim().toLowerCase().replace(/\.$/, '').replace(/\.local$/, '');
    if (localIps.has(address.toLowerCase()) || (localHost !== '' && cleanHost === localHost)) {
      continue;
    }
    const txt: Record<string, string> = {};
    for (const [, key, value] of data.join(';').matchAll(/"([\w-]+)=((?:\\.|[^"\\])*)"/g)) {
      if (!Object.hasOwn(Object.prototype, key)) txt[key] = decode(value);
    }
    const recordMac = (macs.get(address) ?? txt.deviceid ?? '').toLowerCase();
    if (recordMac !== '' && localMacs.has(recordMac)) continue;
    found.push({
      name: decode(name),
      type,
      ipAddress: address,
      host,
      port: +port,
      txt,
      subnet: ranges.find((r) => r.contains(address))?.cidr,
      mac: macs.get(address),
    });
    if (found.length >= 256) break;
  }
  return found;
}
export function discover(
  emit: (d: Discovery) => void,
  call: Run = run,
  options?: { readonly nativeDrm?: boolean },
) {
  let stopped = false,
    timer: ReturnType<typeof setTimeout> | undefined;
  const check = async () => {
    // Native Cast v2 TLS runs in-process (no `go-chromecast` needed); DRM compositor uses native capture + ffmpeg (no `wf-recorder`).
    const tools = options?.nativeDrm
      ? ['avahi-browse', 'doubletake', 'pactl', 'ffmpeg']
      : ['avahi-browse', 'doubletake', 'pactl', 'wf-recorder', 'ffmpeg'];
    const receivers = ['uxplay', 'airshow'];
    const missing = (
      await Promise.all(tools.map(async (tool) => ((await installed(tool)) ? '' : tool)))
    ).filter(Boolean);
    const receiverBackends = (
      await Promise.all(receivers.map(async (tool) => ((await installed(tool)) ? tool : '')))
    ).filter(Boolean);
    if (stopped) return;
    if (missing.includes('avahi-browse')) {
      emit({ source: 'linux', scanning: false, records: [], missing, receiverBackends });
      return;
    }
    const snapshots = new Map<string, ServiceRecord[]>();
    const scan = async () => {
      const neighbors = await call('ip', 'neigh', 'show').catch(() => ''); // MAC is optional.
      const failed = await Promise.all(
        types.map(async (kind) => {
          try {
            const lines = await call('avahi-browse', '-prtk', kind);
            snapshots.set(
              kind,
              avahi(lines, neighbors).filter((s) => s.type === kind),
            );
            return false;
          } catch {
            snapshots.delete(kind);
            return true;
          }
        }),
      );
      if (stopped) return;
      emit({
        source: 'linux',
        records: [...snapshots.values()].flat(),
        missing: failed.some(Boolean) ? [...missing, 'avahi-daemon'] : missing,
        receiverBackends,
        scanning: false,
      });
      timer = setTimeout(scan, 4000);
    };
    await scan();
  };
  void check();
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
