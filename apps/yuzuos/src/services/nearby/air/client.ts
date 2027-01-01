/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { Agent, request } from 'node:https';
import type { IncomingMessage } from 'node:http';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { createGzip } from 'node:zlib';
import type { Certificate } from '../certificate.js';
import { pack } from '../cpio.js';
import { readPlist, writePlist, type Plist } from '../plist.js';
import { cleanName, DeclinedError, NearbyError, type Outgoing } from '../way.js';
import type { Nearby } from '../avahi.js';
import { ARCHIVE, MODEL, PLIST, utiOf } from './words.js';

const HELLO_MS = 4000;
/** A person has to see it, and to think. */
const ASK_MS = 90_000;
const LARGEST = 1024 * 1024;

const read = async (response: IncomingMessage): Promise<Buffer> => {
  const parts: Buffer[] = [];
  let length = 0;
  for await (const part of response) {
    parts.push(Buffer.from(part));
    length += part.length;
    if (length > LARGEST) throw new NearbyError('The device answered something strange.');
  }
  return Buffer.concat(parts);
};

interface Line {
  readonly to: Pick<Nearby, 'address' | 'port'>;
  readonly own: Certificate;
  readonly agent: Agent;
  readonly signal: AbortSignal;
}

/**
 * Devices nearby show certificates of their own making, so there is nothing to check them against.
 * The person sees the name of the device, and the other one who asks.
 */
async function post(
  { to, own, agent, signal }: Line,
  path: string,
  headers: Readonly<Record<string, string | number>>,
  write: (body: ReturnType<typeof request>) => Promise<void> | void,
): Promise<{ readonly code: number; readonly body: Buffer }> {
  let writing: Promise<void> | void = undefined;
  const response = await new Promise<IncomingMessage>((resolve, reject) => {
    const out = request({
      host: to.address,
      port: to.port,
      path,
      method: 'POST',
      agent,
      signal,
      key: own.key,
      cert: own.cert,
      rejectUnauthorized: false,
      headers: { ...headers, 'User-Agent': 'AirDrop/1.0', Connection: 'keep-alive' },
    });
    out.once('response', resolve);
    out.once('error', reject);
    writing = write(out);
    writing?.catch(reject);
  });
  const body = await read(response);
  // An answer may come before all is sent; then the rest is of no use.
  if ((response.statusCode ?? 0) < 400) await writing;
  return { code: response.statusCode ?? 0, body };
}

const postPlist = (line: Line, path: string, value: Plist) => {
  const bytes = writePlist(value);
  return post(line, path, { 'Content-Type': PLIST, 'Content-Length': bytes.length }, (out) => {
    out.end(bytes);
  });
};

const nameIn = (value: Plist): { readonly name: string; readonly model: string } => {
  const said: Partial<Record<string, Plist>> =
    typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value))
      : {};
  const { ReceiverComputerName: name, ReceiverModelName: model } = said;
  return {
    name: typeof name === 'string' ? cleanName(name) : '',
    model: typeof model === 'string' ? model : '',
  };
};

/** Asks a device who it is. Nothing when it does not want to be found. */
export async function discover(
  to: Pick<Nearby, 'address' | 'port'>,
  own: Certificate,
): Promise<{ readonly name: string; readonly model: string } | null> {
  const agent = new Agent({ maxSockets: 1 });
  try {
    const line = { to, own, agent, signal: AbortSignal.timeout(HELLO_MS) };
    const { code, body } = await postPlist(line, '/Discover', {});
    if (code !== 200) return null;
    const who = nameIn(readPlist(body));
    return who.name === '' ? null : who;
  } finally {
    agent.destroy();
  }
}

export async function sendAir(
  to: Pick<Nearby, 'address' | 'port'>,
  own: Certificate,
  self: { readonly id: string; readonly name: string },
  { files, signal, agreed, moved }: Outgoing,
): Promise<void> {
  // The other side knows by the line that this is who has asked.
  const agent = new Agent({ keepAlive: true, maxSockets: 1 });
  try {
    const top = files.filter(({ name }) => !name.includes('/'));
    const asked = await postPlist(
      { to, own, agent, signal: AbortSignal.any([signal, AbortSignal.timeout(ASK_MS)]) },
      '/Ask',
      {
        SenderComputerName: self.name,
        SenderModelName: MODEL,
        SenderID: self.id,
        BundleID: 'com.apple.finder',
        ConvertMediaFormats: false,
        Files: top.map((file) => ({
          FileName: file.name,
          FileType: utiOf(file),
          FileBomPath: `./${file.name}`,
          FileIsDirectory: file.folder,
          ConvertMediaFormats: false,
        })),
      },
    );
    if (asked.code === 401 || asked.code === 403) throw new DeclinedError();
    if (asked.code !== 200) throw new NearbyError('The device did not take the question.');
    agreed();
    let total = 0;
    const counted = files.map((file) => ({
      ...file,
      read: async function* () {
        for await (const piece of file.read()) {
          yield piece;
          total += piece.length;
          moved(total);
        }
      },
    }));
    const { code } = await post(
      { to, own, agent, signal },
      '/Upload',
      { 'Content-Type': ARCHIVE, 'Transfer-Encoding': 'chunked' },
      (out) => pipeline(Readable.from(pack(counted)), createGzip({ level: 1 }), out),
    );
    if (code !== 200) throw new NearbyError('The device did not take the files.');
  } finally {
    agent.destroy();
  }
}
