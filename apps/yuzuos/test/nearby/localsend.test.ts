/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { openCertificate } from '../../src/services/nearby/certificate.js';
import { openLocalSend } from '../../src/services/nearby/localsend.js';
import { outFile, outgoing, person } from './desk.js';

const base = mkdtempSync(join(tmpdir(), 'kgx-nearby-'));
const stops: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const stop of stops.splice(0)) await stop();
});

async function two(who: ReturnType<typeof person>, port: number) {
  const [here, there] = [
    await openCertificate(join(base, 'a')),
    await openCertificate(join(base, 'b')),
  ];
  const taker = await openLocalSend({ own: there, desk: who.desk, port, group: false });
  const giver = await openLocalSend({
    own: here,
    desk: person(false).desk,
    port: port + 1,
    group: false,
  });
  stops.push(taker.stop, giver.stop);
  await taker.show(true);
  const said = {
    alias: 'Phone',
    fingerprint: there.fingerprint,
    port,
    protocol: 'https',
    deviceType: 'mobile',
  };
  giver.meet('127.0.0.1', said);
  return { giver, taker, key: there.fingerprint, said };
}

it('sends files to a device that is what it says', async () => {
  const who = person(true);
  const { giver, key } = await two(who, 53411);
  expect(giver.found()).toMatchObject([{ name: 'Phone', kind: 'phone', address: '127.0.0.1' }]);
  const large = randomBytes(300_000);
  const what = outgoing([outFile('a/фото.png', large), outFile('b.txt', Buffer.from('b'))]);
  await giver.send(key, what);
  expect(who.offers[0]?.files).toEqual([
    { name: 'a/фото.png', size: 300_000 },
    { name: 'b.txt', size: 1 },
  ]);
  expect(who.came['a/фото.png']?.equals(large)).toBe(true);
  expect(who.ends).toEqual(['done']);
  expect(what.moved).toHaveBeenLastCalledWith(300_001);
});

it('gives nothing to another one in its place, nor after a no', async () => {
  const who = person(false);
  const { giver, key, said } = await two(who, 53421);
  await expect(giver.send(key, outgoing([outFile('a', Buffer.from('a'))]))).rejects.toThrow(
    'declined',
  );
  const lie = 'F'.repeat(64);
  giver.meet('127.0.0.1', { ...said, fingerprint: lie });
  const read = vi.fn();
  await expect(
    giver.send(lie, outgoing([{ ...outFile('a', Buffer.from('a')), read }])),
  ).rejects.toThrow('another device');
  expect(read).not.toHaveBeenCalled();
  expect(who.offers).toHaveLength(1);
});
