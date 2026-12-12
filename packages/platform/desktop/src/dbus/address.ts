/* SPDX-License-Identifier: Apache-2.0. */

import { existsSync } from 'node:fs';
import { join } from 'node:path';

/** A Unix socket a bus listens on: a file, or a name in Linux's abstract namespace. */
export interface BusAddress {
  readonly kind: 'path' | 'abstract';
  readonly path: string;
}

function unescape(value: string): string {
  return value.replace(/%([0-9A-Fa-f]{2})?/g, (match: string, hex: string | undefined) => {
    if (!hex) throw new TypeError(`Bad escape in bus address value "${value}".`);
    return String.fromCharCode(Number.parseInt(hex, 16));
  });
}

/** The Unix-socket entries of a D-Bus address list; other transports are skipped. */
export function parseBusAddresses(value: string): BusAddress[] {
  const addresses: BusAddress[] = [];
  for (const entry of value.split(';')) {
    const colon = entry.indexOf(':');
    if (colon < 0 || entry.slice(0, colon) !== 'unix') continue;
    const keys = new Map<string, string>();
    for (const pair of entry.slice(colon + 1).split(',')) {
      const equals = pair.indexOf('=');
      if (equals > 0) keys.set(pair.slice(0, equals), unescape(pair.slice(equals + 1)));
    }
    const path = keys.get('path');
    const abstract = keys.get('abstract');
    if (path) addresses.push({ kind: 'path', path });
    else if (abstract) addresses.push({ kind: 'abstract', path: abstract });
  }
  return addresses;
}

/** `DBUS_SESSION_BUS_ADDRESS`, else the systemd user bus in `XDG_RUNTIME_DIR`. */
export function sessionBusAddresses(env: NodeJS.ProcessEnv = process.env): BusAddress[] {
  const configured = env.DBUS_SESSION_BUS_ADDRESS;
  if (configured) return parseBusAddresses(configured);
  const runtime = env.XDG_RUNTIME_DIR;
  const path = runtime ? join(runtime, 'bus') : undefined;
  return path && existsSync(path) ? [{ kind: 'path', path }] : [];
}
