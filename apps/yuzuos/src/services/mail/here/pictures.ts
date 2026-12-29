/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { lookup } from 'node:dns';
import { request } from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';
import { bytesToDataUrl } from '@kgx/desktop/data';

/** Addresses of this computer, of the home and of the office: a letter must not reach into them. */
const INSIDE = new BlockList();
for (const [net, bits] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 3],
] as const)
  INSIDE.addSubnet(net, bits, 'ipv4');
for (const [net, bits] of [
  ['::', 127],
  ['64:ff9b::', 96],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
] as const)
  INSIDE.addSubnet(net, bits, 'ipv6');

/** Also true for an address of IPv4 that is written as one of IPv6. */
export const isInside = (address: string): boolean =>
  INSIDE.check(address, isIP(address) === 6 ? 'ipv6' : 'ipv4');

/** Looks a name up once, and lets only an address through that is out in the world. */
const outside: LookupFunction = (host, options, done) => {
  lookup(host, { ...options, all: true }, (error, found) => {
    const good = error ? [] : found.filter(({ address }) => !isInside(address));
    const [first] = good;
    if (error || !first) done(error ?? new Error(`${host} is not out in the world.`), '', 4);
    else if (options.all === true) done(null, good);
    else done(null, first.address, first.family);
  });
};

const MOST = 12_000_000;
const PATIENCE = 12_000;
const HOPS = 4;

/** What is at an address, or where it leads to. */
type Get = (url: URL) => Promise<{ type: string; bytes: Uint8Array } | { to: string } | null>;
const get: Get = (url) =>
  new Promise((done, failed) => {
    // Nothing tells who asks: no cookies, no page that it is shown on, no name of a program.
    const asked = request(
      url,
      { lookup: outside, headers: { accept: 'image/*' }, signal: AbortSignal.timeout(PATIENCE) },
      (answer) => {
        const { statusCode = 0, headers } = answer;
        const over = (value: Awaited<ReturnType<Get>>): void => {
          answer.destroy();
          done(value);
        };
        if (statusCode >= 300 && statusCode < 400 && headers.location !== undefined)
          return over({ to: headers.location });
        const type = headers['content-type'] ?? '';
        if (statusCode !== 200 || !type.startsWith('image/')) return over(null);
        const parts: Buffer[] = [];
        let size = 0;
        answer.on('data', (part: Buffer) => {
          size += part.length;
          if (size > MOST) over(null);
          else parts.push(part);
        });
        answer.once('end', () => done({ type, bytes: new Uint8Array(Buffer.concat(parts)) }));
        answer.once('error', failed);
      },
    );
    asked.once('error', failed);
    asked.end();
  });

/** A picture that a letter shows from elsewhere; null where there is none to show. */
export async function pictureHere(address: string, ask: Get = get): Promise<string | null> {
  let next = address;
  for (let hop = 0; hop < HOPS; hop += 1) {
    const url = URL.parse(next);
    if (url?.protocol !== 'https:') return null;
    const host = url.hostname.replace(/^\[|\]$/g, '');
    // An address needs no name to be looked up.
    if (isIP(host) !== 0 && isInside(host)) return null;
    const found = await ask(url);
    if (!found) return null;
    if ('bytes' in found) return bytesToDataUrl(found.bytes, found.type);
    next = URL.parse(found.to, url)?.href ?? '';
  }
  return null;
}
