/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { readBattery } from '../../src/services/locator/findd.js';
import { placeBy, readStations } from '../../src/services/locator/place.js';
import { createSightings } from '../../src/services/locator/seen.js';
import { readVolume } from '../../src/services/locator/sound.js';

const HERE = { lat: 1.5, lon: 2.5, accuracyM: 40 };
const buds = {
  id: 'buds',
  name: 'Buds',
  kind: 'earbuds',
  charge: { left: { level: 70 } },
} as const;

it('knows where a device is while it is connected, and where it was after that', () => {
  let kept: string | null = null;
  const store = { load: () => kept, save: (text: string) => void (kept = text) };
  const [never] = createSightings(store, vi.fn()).list([buds], HERE, 100);
  expect(never).toMatchObject({ online: false, form: 'headphones', battery: { level: 70 } });
  expect(never?.coord).toBeUndefined();
  createSightings(store, vi.fn()).list([{ ...buds, connected: true }], HERE, 200);

  const again = createSightings(store, vi.fn());
  expect(again.list([buds], { ...HERE, lat: 9 }, 300)).toMatchObject([
    { online: false, coord: HERE, updatedAt: 200 },
  ]);
});

it('says when the file of the places cannot be read, and goes on without it', () => {
  const report = vi.fn();
  const sightings = createSightings({ load: () => '{', save: vi.fn() }, report);
  expect(report).toHaveBeenCalledOnce();
  expect(sightings.list([buds], undefined)).toHaveLength(1);
});

it('reads the networks around and asks where they are', async () => {
  const stations = readStations('AA\\:BB\\:CC\\:DD\\:EE\\:0F:50\nnonsense\n');
  expect(stations).toEqual([{ macAddress: 'aa:bb:cc:dd:ee:0f', signalStrength: -70 }]);
  const answer =
    (body: unknown, status = 200) =>
    async () =>
      new Response(JSON.stringify(body), { status });
  const place = { location: { lat: 1, lng: 2 }, accuracy: 25.4 };
  expect(await placeBy(stations, answer(place))).toEqual({ lat: 1, lon: 2, accuracyM: 25 });
  expect(await placeBy(stations, answer({}, 404))).toBeUndefined();
  await expect(placeBy(stations, answer({}, 500))).rejects.toThrow('500');
});

it('finds the battery of a notebook and none in a desktop', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'supplies-'));
  try {
    expect(await readBattery(folder)).toBeUndefined();
    mkdirSync(join(folder, 'BAT0'));
    writeFileSync(join(folder, 'BAT0/capacity'), '63\n');
    writeFileSync(join(folder, 'BAT0/status'), 'Discharging\n');
    expect(await readBattery(folder)).toEqual({ level: 63, charging: false, source: 'system' });
  } finally {
    rmSync(folder, { recursive: true });
  }
});

it('remembers how loud it was', () => {
  expect(readVolume('Volume: 0.42 [MUTED]\n')).toEqual({ level: 0.42, muted: true });
  expect(readVolume('Volume: 1.00\n')).toEqual({ level: 1, muted: false });
});
