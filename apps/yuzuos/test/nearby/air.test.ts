/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { openAir } from '../../src/services/nearby/air/way.js';
import type { Nearby } from '../../src/services/nearby/avahi.js';
import { afterEach, expect, it, vi } from 'vitest';
import { discover, sendAir } from '../../src/services/nearby/air/client.js';
import { offerOf, serveAir } from '../../src/services/nearby/air/server.js';
import { openCertificate } from '../../src/services/nearby/certificate.js';
import { outFile, outgoing, person } from './desk.js';

const folder = mkdtempSync(join(tmpdir(), 'kgx-nearby-'));
const stops: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const stop of stops.splice(0)) await stop();
});
const self = { id: '0123456789ab', name: 'Sender' };

async function open(who: ReturnType<typeof person>) {
  const own = await openCertificate(folder);
  const server = await serveAir(own, who.desk);
  stops.push(server.close);
  return { own, to: { address: '127.0.0.1', port: server.port } };
}

it('makes the certificate once, for the eyes of the person only', async () => {
  const [first, second] = [await openCertificate(folder), await openCertificate(folder)];
  expect(second.fingerprint).toBe(first.fingerprint);
  expect(first.fingerprint).toMatch(/^[\dA-F]{64}$/);
  expect(statSync(join(folder, 'certificate.pem')).mode & 0o777).toBe(0o600);
});

it('says who it is, asks, and takes the files', async () => {
  const who = person(true);
  const { own, to } = await open(who);
  expect(await discover(to, own)).toEqual({ name: 'Тест Yuzu', model: 'YuzuOS' });
  const large = randomBytes(700_000);
  const what = outgoing([
    outFile('море.png', large, 65_536),
    { ...outFile('trip', Buffer.alloc(0)), folder: true },
    outFile('trip/a.txt', Buffer.from('hello')),
  ]);
  await sendAir(to, own, self, what);
  expect(who.offers).toEqual([
    { from: { name: 'Sender', kind: 'computer' }, files: [{ name: 'море.png' }, { name: 'trip' }] },
  ]);
  expect(who.came['море.png']?.equals(large)).toBe(true);
  expect(who.came['trip/a.txt']?.toString()).toBe('hello');
  expect(who.came.trip).toBeNull();
  expect(who.ends).toEqual(['done']);
  expect(what.agreed).toHaveBeenCalled();
  expect(what.moved).toHaveBeenLastCalledWith(700_005);
});

it('takes nothing when the person says no, nor from one who did not ask', async () => {
  const who = person(false);
  const { own, to } = await open(who);
  await expect(sendAir(to, own, self, outgoing([outFile('a', Buffer.from('a'))]))).rejects.toThrow(
    'declined',
  );
  const { stdout } = await promisify(execFile)('curl', [
    '-sk',
    '-m',
    '5',
    '-o',
    '/dev/null',
    '-w',
    '%{http_code}',
    '--data-binary',
    'x',
    `https://127.0.0.1:${to.port}/Upload`,
  ]);
  expect(stdout).toBe('401');
  expect(who.came).toEqual({});
});

it('reads what a stranger offers with care', () => {
  const offer = offerOf({
    SenderComputerName: 'A\u202eb\u0000',
    SenderModelName: 'iPhone17,1',
    Items: ['file:///etc/passwd', 'https://example.org/a'],
  });
  expect(offer).toEqual({
    from: { name: 'Ab', kind: 'phone' },
    files: [],
    link: 'https://example.org/a',
  });
});

it('survives a failed publish, repeated look and a peer moving to a new port', async () => {
  const { own, to } = await open(person(true));
  const other = await open(person(true));
  const listener: { change?: (all: readonly Nearby[]) => void } = {};
  const leave = vi.fn();
  const publish = vi
    .fn()
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValue(async () => undefined);
  const air = await openAir(
    person(true).desk,
    {
      publish,
      browse: async (_type, change) => {
        listener.change = change;
        return leave;
      },
    },
    own,
  );
  stops.push(air.stop);
  await expect(air.show(true)).rejects.toThrow('offline');
  expect(air.port).toBeUndefined();
  await air.show(true);
  expect(air.port).toBeGreaterThan(0);
  await air.look(true);
  await air.look(true);
  expect(leave).not.toHaveBeenCalled();
  const peer = { ...to, instance: 'peer', facts: new Map<string, string>() };
  listener.change?.([peer]);
  await vi.waitFor(() => expect(air.found()).toMatchObject([{ port: to.port }]));
  listener.change?.([{ ...peer, port: other.to.port }]);
  await vi.waitFor(() => expect(air.found()).toMatchObject([{ port: other.to.port }]));
  listener.change?.([peer]);
  await air.look(false);
  listener.change?.([peer]);
  expect(air.found()).toEqual([]);
  expect(leave).toHaveBeenCalledOnce();
});
