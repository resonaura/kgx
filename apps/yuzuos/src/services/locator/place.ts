/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { GeoCoord } from '@kgx/desktop/programs';
import { fields, number } from '../bus.js';

const run = promisify(execFile);
const APPLE_WLOC = 'https://gs-loc.apple.com/clls/wloc';
const BEACON_DB = 'https://api.beacondb.net/v1/geolocate';
const IP_WHOIS = 'https://ipwho.is/';
const GEO_JS = 'https://get.geojs.io/v1/ip/geo.json';
const MOST = 16;

export interface Station {
  readonly macAddress: string;
  readonly signalStrength: number;
}

/** Normalizes a MAC address (padding short octets like `6c:5` -> `6c:05`) for reliable matching. */
function normalizeMac(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .split(':')
    .map((part) => part.padStart(2, '0'))
    .join(':');
}

/** What `nmcli -t -f BSSID,SIGNAL` prints: the colons of the address are escaped. */
export function readStations(printed: string): readonly Station[] {
  const seen = new Map<string, Station>();
  for (const line of printed.split('\n')) {
    const found = /^([0-9a-f:]{11,17}):(\d+)$/i.exec(line.replaceAll('\\:', ':'));
    if (!found?.[1]) continue;
    const macAddress = normalizeMac(found[1]);
    const signalStrength = Math.round(-100 + Number(found[2]) * 0.6);
    const prev = seen.get(macAddress);
    if (!prev || signalStrength > prev.signalStrength) {
      seen.set(macAddress, { macAddress, signalStrength });
    }
  }
  return [...seen.values()]
    .toSorted((a, b) => b.signalStrength - a.signalStrength)
    .slice(0, MOST);
}

export async function nearStations(): Promise<readonly Station[]> {
  try {
    const { stdout } = await run(
      'nmcli',
      ['-t', '-f', 'BSSID,SIGNAL', 'dev', 'wifi', 'list', '--rescan', 'auto'],
      { timeout: 6000 },
    );
    return readStations(stdout);
  } catch {
    return [];
  }
}

export function readPlace(answer: unknown): GeoCoord | undefined {
  const { location, accuracy } = fields(answer);
  const { lat, lng } = fields(location);
  if (typeof lat !== 'number' || typeof lng !== 'number') return undefined;
  return { lat, lon: lng, accuracyM: Math.round(number(accuracy)) || 1000 };
}

/** Encodes a minimal `gs-loc.apple.com/clls/wloc` protobuf query for the visible Wi-Fi BSSIDs. */
function encodeAppleWlocRequest(macs: readonly string[]): Uint8Array {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  for (const mac of macs) {
    const macBytes = enc.encode(mac);
    const entry = new Uint8Array(2 + macBytes.length);
    entry[0] = 0x0a;
    entry[1] = macBytes.length;
    entry.set(macBytes, 2);
    const wrap = new Uint8Array(2 + entry.length);
    wrap[0] = 0x12;
    wrap[1] = entry.length;
    wrap.set(entry, 2);
    parts.push(wrap);
  }
  const tail = new Uint8Array([0x18, 0x00, 0x20, 0x01]);
  const bodyLen = parts.reduce((sum, p) => sum + p.length, tail.length);
  const body = new Uint8Array(bodyLen);
  let pos = 0;
  for (const p of parts) {
    body.set(p, pos);
    pos += p.length;
  }
  body.set(tail, pos);

  const locale = enc.encode('en_US');
  const app = enc.encode('com.apple.locationd');
  const ver = enc.encode('17.5.21F79');
  const hdr = new Uint8Array([
    0x00,
    0x01,
    0x00,
    locale.length,
    ...locale,
    0x00,
    app.length,
    ...app,
    0x00,
    ver.length,
    ...ver,
    0x00,
    0x00,
    0x00,
    0x01,
    0x00,
    0x00,
    (body.length >> 8) & 0xff,
    body.length & 0xff,
  ]);
  const out = new Uint8Array(hdr.length + body.length);
  out.set(hdr, 0);
  out.set(body, hdr.length);
  return out;
}

interface WlocHit {
  readonly mac: string;
  readonly lat: number;
  readonly lon: number;
  readonly accuracyM: number;
}

function readVarint(buf: Uint8Array, state: { pos: number }): bigint {
  let value = 0n;
  let shift = 0n;
  while (state.pos < buf.length) {
    const byte = buf[state.pos++]!;
    value |= BigInt(byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) break;
    shift += 7n;
    if (shift > 63n) break;
  }
  return value;
}

function skipWire(buf: Uint8Array, wire: number, state: { pos: number }): void {
  if (wire === 0) readVarint(buf, state);
  else if (wire === 1) state.pos += 8;
  else if (wire === 2) state.pos += Number(readVarint(buf, state));
  else if (wire === 5) state.pos += 4;
  else state.pos = buf.length;
}

function parseWlocLocation(buf: Uint8Array): { lat: number; lon: number; accuracyM: number } | null {
  const state = { pos: 0 };
  let rawLat: bigint | undefined;
  let rawLon: bigint | undefined;
  let rawAcc = 50;
  while (state.pos < buf.length) {
    const tag = Number(readVarint(buf, state));
    const field = tag >> 3;
    const wire = tag & 7;
    if (wire === 0) {
      const val = readVarint(buf, state);
      if (field === 1) rawLat = BigInt.asIntN(64, val);
      else if (field === 2) rawLon = BigInt.asIntN(64, val);
      else if (field === 3) rawAcc = Math.max(10, Number(BigInt.asIntN(64, val)));
    } else {
      skipWire(buf, wire, state);
    }
  }
  if (rawLat === undefined || rawLon === undefined) return null;
  if (rawLat === -18000000000n || rawLon === -18000000000n) return null;
  const lat = Number(rawLat) * 1e-8;
  const lon = Number(rawLon) * 1e-8;
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    return null;
  }
  return { lat, lon, accuracyM: rawAcc };
}

/** Parses an Apple `wloc` binary protobuf response into positioned Wi-Fi AP records. */
export function parseAppleWlocResponse(bytes: Uint8Array): readonly WlocHit[] {
  if (bytes.length <= 10) return [];
  const dec = new TextDecoder();
  const pb = bytes.subarray(10);
  const state = { pos: 0 };
  const hits: WlocHit[] = [];
  while (state.pos < pb.length) {
    const tag = Number(readVarint(pb, state));
    const field = tag >> 3;
    const wire = tag & 7;
    if (field === 2 && wire === 2) {
      const len = Number(readVarint(pb, state));
      const sub = pb.subarray(state.pos, state.pos + len);
      state.pos += len;
      const inner = { pos: 0 };
      let mac = '';
      let loc: { lat: number; lon: number; accuracyM: number } | null = null;
      while (inner.pos < sub.length) {
        const itag = Number(readVarint(sub, inner));
        const ifield = itag >> 3;
        const iwire = itag & 7;
        if (ifield === 1 && iwire === 2) {
          const slen = Number(readVarint(sub, inner));
          mac = normalizeMac(dec.decode(sub.subarray(inner.pos, inner.pos + slen)));
          inner.pos += slen;
        } else if (ifield === 2 && iwire === 2) {
          const slen = Number(readVarint(sub, inner));
          loc = parseWlocLocation(sub.subarray(inner.pos, inner.pos + slen));
          inner.pos += slen;
        } else {
          skipWire(sub, iwire, inner);
        }
      }
      if (mac && loc) hits.push({ mac, ...loc });
    } else {
      skipWire(pb, wire, state);
    }
  }
  return hits;
}

/** Resolves accurate (~20-50m) coordinates from visible Wi-Fi BSSIDs via Apple's public `wloc`. */
export async function appleWloc(
  stations: readonly Station[],
  ask: typeof fetch = fetch,
): Promise<GeoCoord | undefined> {
  if (stations.length === 0) return undefined;
  const reply = await ask(APPLE_WLOC, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      'user-agent': 'locationd/2890.16.16 CFNetwork/1496.0.7 Darwin/23.5.0',
    },
    body: encodeAppleWlocRequest(stations.map((s) => s.macAddress)) as BodyInit,
    signal: AbortSignal.timeout(8_000),
  });
  if (!reply.ok) return undefined;
  const hits = parseAppleWlocResponse(new Uint8Array(await reply.arrayBuffer()));
  if (hits.length === 0) return undefined;
  const rssiByMac = new Map(stations.map((s) => [normalizeMac(s.macAddress), s.signalStrength]));
  const direct = hits.filter((h) => rssiByMac.has(h.mac));
  const pool = direct.length > 0 ? direct : hits;
  let sumW = 0;
  let sumLat = 0;
  let sumLon = 0;
  let bestAcc = Infinity;
  for (const h of pool) {
    const rssi = rssiByMac.get(h.mac) ?? -85;
    const w = Math.pow(10, Math.max(-100, Math.min(-25, rssi)) / 25) / Math.max(15, h.accuracyM);
    sumW += w;
    sumLat += h.lat * w;
    sumLon += h.lon * w;
    if (h.accuracyM < bestAcc) bestAcc = h.accuracyM;
  }
  if (sumW <= 0) return undefined;
  return {
    lat: sumLat / sumW,
    lon: sumLon / sumW,
    accuracyM: Math.round(Number.isFinite(bestAcc) ? bestAcc : 50),
  };
}

/** Accurate IP-level fallback when no Wi-Fi BSSID is matched (avoids BeaconDB's stale IP DB). */
async function ipFallback(ask: typeof fetch): Promise<GeoCoord | undefined> {
  try {
    const res = await ask(IP_WHOIS, { signal: AbortSignal.timeout(6_000) });
    if (res.ok) {
      const data = fields(await res.json());
      if (data.success !== false && typeof data.latitude === 'number' && typeof data.longitude === 'number') {
        return { lat: data.latitude, lon: data.longitude, accuracyM: 5000 };
      }
    }
  } catch {
    // Try secondary GeoIP endpoint below.
  }
  try {
    const res = await ask(GEO_JS, { signal: AbortSignal.timeout(6_000) });
    if (res.ok) {
      const data = fields(await res.json());
      const lat = Number(data.latitude);
      const lon = Number(data.longitude);
      if (Number.isFinite(lat) && Number.isFinite(lon)) {
        return { lat, lon, accuracyM: 8000 };
      }
    }
  } catch {
    // All IP fallbacks unavailable.
  }
  return undefined;
}

/**
 * Resolves the machine's location cleanly:
 * 1. Apple Wi-Fi BSSID geolocation (`wloc`, 20–50m accuracy).
 * 2. BeaconDB Wi-Fi BSSID lookup (`considerIp: false` so stale GeoIP never overrides).
 * 3. Regional IP geolocation fallback (`ipwho.is` -> `get.geojs.io`).
 */
export async function placeBy(
  stations: readonly Station[],
  ask: typeof fetch = fetch,
): Promise<GeoCoord | undefined> {
  if (stations.length > 0) {
    try {
      const exact = await appleWloc(stations, ask);
      if (exact) return exact;
    } catch {
      // Fall through to BeaconDB Wi-Fi lookup.
    }
    try {
      const reply = await ask(BEACON_DB, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ considerIp: false, wifiAccessPoints: stations }),
        signal: AbortSignal.timeout(8_000),
      });
      if (reply.ok) {
        const place = readPlace(await reply.json());
        if (place) return place;
      }
    } catch {
      // Fall through to regional IP geolocation.
    }
  }
  return ipFallback(ask);
}
