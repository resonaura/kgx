/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { GeoCoord } from '@kgx/desktop/programs';
import { fields, number } from '../bus.js';

const run = promisify(execFile);
const SERVICE = 'https://api.beacondb.net/v1/geolocate';
const MOST = 16;

export interface Station {
  readonly macAddress: string;
  readonly signalStrength: number;
}

/** What `nmcli -t -f BSSID,SIGNAL` prints: the colons of the address are escaped. */
export function readStations(printed: string): readonly Station[] {
  return printed
    .split('\n')
    .flatMap((line) => {
      const found = /^([0-9a-f:]{17}):(\d+)$/i.exec(line.replaceAll('\\:', ':'));
      if (!found?.[1]) return [];
      const signalStrength = Math.round(-100 + Number(found[2]) * 0.6);
      return [{ macAddress: found[1].toLowerCase(), signalStrength }];
    })
    .slice(0, MOST);
}

export async function nearStations(): Promise<readonly Station[]> {
  const { stdout } = await run('nmcli', ['-t', '-f', 'BSSID,SIGNAL', 'dev', 'wifi', 'list'], {
    timeout: 6000,
  });
  return readStations(stdout);
}

export function readPlace(answer: unknown): GeoCoord | undefined {
  const { location, accuracy } = fields(answer);
  const { lat, lng } = fields(location);
  if (typeof lat !== 'number' || typeof lng !== 'number') return undefined;
  return { lat, lon: lng, accuracyM: Math.round(number(accuracy)) || 1000 };
}

/**
 * Asks the open BeaconDB where the networks around are. With too few of them it goes by the
 * address of the computer, and says itself how little that tells.
 */
export async function placeBy(
  stations: readonly Station[],
  ask: typeof fetch = fetch,
): Promise<GeoCoord | undefined> {
  const reply = await ask(SERVICE, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ considerIp: true, wifiAccessPoints: stations }),
    signal: AbortSignal.timeout(10_000),
  });
  // It answers so when it knows none of them.
  if (reply.status === 404) return undefined;
  if (!reply.ok) throw new Error(`BeaconDB answered ${reply.status}`);
  return readPlace(await reply.json());
}
