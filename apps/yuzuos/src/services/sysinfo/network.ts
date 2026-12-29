/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { networkInterfaces } from 'node:os';
import {
  fact,
  group,
  NOTHING_FOUND,
  phrase,
  type InfoItem,
  type InfoTable,
} from '@kgx/desktop/programs';
import type { Ask, Files } from './read.js';

/** One line of `nmcli -t`: colons part the fields, and one that belongs to a field has a stroke before it. */
export const nmcliFields = (line: string): readonly string[] =>
  line.split(/(?<!\\):/).map((one) => one.replace(/\\(.)/g, '$1'));

export async function interfaces(files: Files): Promise<InfoTable> {
  const ROOT = 'sys/class/net';
  const routes = (await files.text('proc/net/route')) ?? '';
  const names = ((await files.text('etc/resolv.conf')) ?? '')
    .split('\n')
    .flatMap((line) => /^nameserver\s+(\S+)/.exec(line)?.[1] ?? []);
  const known = networkInterfaces();
  const items = await Promise.all(
    (await files.list(ROOT)).map(async (id): Promise<InfoItem> => {
      const wireless = (await files.list(ROOT, id, 'wireless')).length > 0;
      const speed = await files.number(ROOT, id, 'speed');
      const state = await files.text(ROOT, id, 'operstate');
      const addresses = known[id] ?? [];
      const of = (family: string) =>
        addresses
          .filter((one) => one.family === family)
          .map(({ cidr, address }) => cidr ?? address)
          .join(', ');
      const [, gate] = new RegExp(`^${id}\\t00000000\\t([0-9A-F]{8})`, 'm').exec(routes) ?? [];
      const type = id === 'lo' ? 'Loopback' : wireless ? 'Wi-Fi' : 'Ethernet';
      return {
        id,
        name: id,
        cells: { type, address: of('IPv4') || '—' },
        facts: [
          ...fact('Type', type),
          ...fact('Status', phrase(state === 'up' || id === 'lo' ? 'Connected' : 'Not Connected')),
          ...fact('MAC Address', await files.text(ROOT, id, 'address')),
          ...fact('Speed', speed && speed > 0 ? `${speed} Mb/s` : undefined),
          ...fact('Driver', await files.link(ROOT, id, 'device/driver')),
          ...group('IPv4', [
            ...fact('Addresses', of('IPv4')),
            // The kernel writes it from its end.
            ...fact(
              'Router',
              gate &&
                (gate.match(/../g) ?? [])
                  .toReversed()
                  .map((one) => Number.parseInt(one, 16))
                  .join('.'),
            ),
          ]),
          ...group('IPv6', fact('Addresses', of('IPv6'))),
          ...(gate ? fact('DNS', names.join(', ')) : []),
        ],
      };
    }),
  );
  return {
    columns: [
      { id: 'type', label: 'Type', width: 120 },
      { id: 'address', label: 'Address', width: 180 },
    ],
    items,
  };
}

const WIFI = [
  'IN-USE',
  'SSID',
  'BSSID',
  'MODE',
  'CHAN',
  'FREQ',
  'RATE',
  'SIGNAL',
  'SECURITY',
] as const;
export function wifiNetworks(text: string, link: string): InfoTable {
  const seen = text
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [used, ssid, bssid, mode, channel, frequency, rate, signal, security] =
        nmcliFields(line);
      return { on: used === '*', ssid, bssid, mode, channel, frequency, rate, signal, security };
    })
    .toSorted((a, b) => Number(b.on) - Number(a.on) || Number(b.signal) - Number(a.signal));
  const phy = /^\s*(?:tx|rx) bitrate:.*?\b(EHT|HE|VHT|HT)-?MCS|\b(EHT|HE|VHT)\b|\bMCS\b/m.exec(
    link,
  );
  const ways = new Map([
    ['EHT', '802.11be'],
    ['HE', '802.11ax'],
    ['VHT', '802.11ac'],
    ['HT', '802.11n'],
  ]);
  const letters = phy?.[1] ?? phy?.[2] ?? (phy ? 'HT' : undefined);
  const mode = letters && ways.get(letters);
  const [, level] = /signal: (-\d+) dBm/.exec(link) ?? [];
  return {
    columns: [
      { id: 'channel', label: 'Channel', width: 140 },
      { id: 'signal', label: 'Signal', width: 80 },
      { id: 'security', label: 'Security', width: 130 },
    ],
    items: seen.map((one): InfoItem => {
      const channel = `${one.channel} (${one.frequency})`;
      return {
        id: one.bssid ?? channel,
        name: one.ssid || phrase('Unknown'),
        cells: { channel, signal: `${one.signal} %`, security: one.security || phrase('None') },
        facts: [
          ...fact('Current Network', one.on),
          ...fact('BSSID', one.bssid),
          ...fact('PHY Mode', one.on ? mode : undefined),
          ...fact('Channel', channel),
          ...fact('Signal', `${one.signal} %${one.on && level ? ` (${level} dBm)` : ''}`),
          ...fact('Transmit Rate', one.rate),
          ...fact('Security', one.security || phrase('None')),
          ...fact('Mode', one.mode),
        ],
      };
    }),
  };
}
export async function wifi(files: Files, ask: Ask): Promise<InfoTable> {
  // What was found last is enough: to look again would take long and interrupt the network.
  const seen = await ask('nmcli', [
    '-t',
    '-f',
    WIFI.join(','),
    'device',
    'wifi',
    'list',
    '--rescan',
    'no',
  ]);
  let link = '';
  for (const id of await files.list('sys/class/net'))
    if ((await files.list('sys/class/net', id, 'wireless')).length > 0)
      // Without `iw` the mode is not known, and the rest is.
      link = await ask('iw', ['dev', id, 'link']).catch(() => '');
  return wifiNetworks(seen, link);
}

/** The connections that the person has: each says how this computer is on a network. */
export async function locations(ask: Ask): Promise<InfoTable> {
  const told = await ask('nmcli', [
    '-t',
    '-f',
    'NAME,UUID,TYPE,DEVICE,AUTOCONNECT',
    'connection',
    'show',
  ]);
  return {
    columns: [
      { id: 'type', label: 'Type', width: 150 },
      { id: 'status', label: 'Status', width: 120 },
    ],
    items: told
      .split('\n')
      .filter(Boolean)
      .map((line): InfoItem => {
        const [name = '', id = name, type = '', device = '', auto] = nmcliFields(line);
        const status = phrase(device ? 'Connected' : 'Not Connected');
        return {
          id,
          name,
          cells: { type, status },
          facts: [
            ...fact('Status', status),
            ...fact('Type', type),
            ...fact('Interface', device),
            ...fact('Automatic', auto === 'yes'),
            ...fact('Identifier', id),
          ],
        };
      }),
  };
}

export async function firewall(ask: Ask): Promise<InfoTable> {
  const told = await ask('firewall-cmd', ['--list-all']);
  const [head = '', ...lines] = told.split('\n');
  const of = new Map(
    lines.map((line) => {
      const [name = '', ...rest] = line.split(':');
      return [name.trim(), rest.join(':').trim()] as const;
    }),
  );
  if (!head) return NOTHING_FOUND;
  return {
    items: [
      {
        id: 'firewall',
        name: phrase('Firewall Settings'),
        facts: [
          ...fact('Zone', head.replace(/\s*\(.*/, '')),
          ...fact('Enabled', head.includes('active')),
          ...fact('Mode', of.get('target')),
          ...fact('Interfaces', of.get('interfaces')),
          ...fact('Services', of.get('services')),
          ...fact('Port', of.get('ports')),
        ],
      },
    ],
  };
}

const REMOTE =
  /^(nfs4?|cifs|smb3?|sshfs|fuse\.sshfs|fuse\.gvfsd-fuse|davfs|fuse\.rclone|9p|ceph|afs)$/;
export async function volumes(files: Files): Promise<InfoTable> {
  const items = ((await files.text('proc/self/mounts')) ?? '')
    .split('\n')
    .flatMap((line): readonly InfoItem[] => {
      const [from = '', at = '', type = ''] = line
        .split(' ')
        .map((one) =>
          one.replace(/\\(\d{3})/g, (_, code: string) =>
            String.fromCharCode(Number.parseInt(code, 8)),
          ),
        );
      if (!REMOTE.test(type)) return [];
      return [
        {
          id: at,
          name: at.slice(at.lastIndexOf('/') + 1) || at,
          cells: { type, at },
          facts: [...fact('Type', type), ...fact('Mount Point', at), ...fact('Mounted From', from)],
        },
      ];
    });
  return items.length === 0
    ? NOTHING_FOUND
    : {
        columns: [
          { id: 'type', label: 'Type', width: 110 },
          { id: 'at', label: 'Mount Point', width: 220 },
        ],
        items,
      };
}
