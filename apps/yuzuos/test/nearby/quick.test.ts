/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { randomBytes } from 'node:crypto';
import { afterEach, expect, it } from 'vitest';
import type { Announcer, Nearby } from '../../src/services/nearby/avahi.js';
import { message, Said } from '../../src/services/nearby/quick/proto.js';
import { infoOf, openQuick, readInfo } from '../../src/services/nearby/quick/way.js';
import { outFile, outgoing, person } from './desk.js';

const stops: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const stop of stops.splice(0)) await stop();
});

/** A network in which everyone hears all at once. */
function network(): Announcer {
  const all = new Map<string, Nearby>();
  const heard = new Set<(all: readonly Nearby[]) => void>();
  const tell = (): void => heard.forEach((listener) => listener([...all.values()]));
  return {
    publish: async (_type, instance, port, facts) => {
      all.set(instance, {
        instance,
        port,
        address: '127.0.0.1',
        facts: new Map(Object.entries(facts)),
      });
      tell();
      return async () => void all.delete(instance);
    },
    browse: async (_type, changed) => {
      heard.add(changed);
      changed([...all.values()]);
      return () => heard.delete(changed);
    },
  };
}

async function two(who: ReturnType<typeof person>) {
  const air = network();
  const taker = await openQuick(who.desk, air);
  const giver = await openQuick({ ...person(false).desk, name: () => 'Android' }, air);
  stops.push(taker.stop, giver.stop);
  await taker.show(true);
  await giver.look(true);
  return { giver, key: giver.found()[0]?.key ?? '' };
}

it('writes messages as the others read them', () => {
  // 150 in the first field, and "testing" in the second, as the makers of the format show it.
  expect(message([1, 150], [2, 'testing']).toString('hex')).toBe('089601120774657374696e67');
  const said = new Said(message([1, -5n], [3, message([1, true])]));
  expect(said.big(1)).toBe(-5n);
  expect(said.in(3).number(1)).toBe(1);
  expect(() => new Said(Buffer.from('12ff', 'hex'))).toThrow('broken');
});

it('tells what it is', () => {
  expect(readInfo(infoOf('Ноут 葵'))).toEqual({ name: 'Ноут 葵', kind: 'computer' });
  expect(readInfo(Buffer.alloc(0)).name).toBe('');
});

it('brings files over a line that only the two can read, with the same digits on both sides', async () => {
  const who = person(true);
  const { giver, key } = await two(who);
  expect(giver.found()).toMatchObject([{ name: 'Тест Yuzu', kind: 'computer' }]);
  const large = randomBytes(1_300_000);
  const codes: string[] = [];
  const what = outgoing(
    [
      outFile('фото.png', large, 600_000),
      outFile('empty', Buffer.alloc(0)),
      outFile('d/b.txt', Buffer.from('b')),
    ],
    { code: (digits) => codes.push(digits) },
  );
  await giver.send(key, what);
  expect(who.came['фото.png']?.equals(large)).toBe(true);
  expect(who.came.empty?.length).toBe(0);
  expect(who.came['d/b.txt']?.toString()).toBe('b');
  expect(who.offers[0]).toMatchObject({ from: { name: 'Android' }, code: codes[0] });
  expect(codes[0]).toMatch(/^\d{4}$/);
  expect(who.ends).toEqual(['done']);
  expect(what.moved).toHaveBeenLastCalledWith(1_300_001);
});

it('brings nothing after a no', async () => {
  const who = person(false);
  const { giver, key } = await two(who);
  await expect(giver.send(key, outgoing([outFile('a', Buffer.from('a'))]))).rejects.toThrow(
    'declined',
  );
  expect(who.came).toEqual({});
});
