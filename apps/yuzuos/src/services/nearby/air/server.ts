/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createServer, type Server } from 'node:https';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AddressInfo, Socket } from 'node:net';
import { createGunzip } from 'node:zlib';
import type { Certificate } from '../certificate.js';
import { unpack } from '../cpio.js';
import { Feed } from '../feed.js';
import { readPlist, writePlist, type Plist } from '../plist.js';
import { cleanName, kindOfModel, type Desk, type Offer, type Taking } from '../way.js';
import { ABILITIES, MODEL, PLIST } from './words.js';

/** A question with a small picture in it is far below this. */
const LARGEST = 8 * 1024 * 1024;
const FILES = 2000;

async function bodyOf(request: IncomingMessage): Promise<Buffer> {
  const parts: Buffer[] = [];
  let length = 0;
  for await (const part of request) {
    const bytes = Buffer.from(part);
    length += bytes.length;
    if (length > LARGEST) throw new Error('The question is too long');
    parts.push(bytes);
  }
  return Buffer.concat(parts);
}

const fieldsOf = (value: Plist | undefined): Readonly<Record<string, Plist>> =>
  typeof value === 'object' && !Array.isArray(value) && !(value instanceof Uint8Array)
    ? Object.fromEntries(Object.entries(value))
    : {};
const listOf = (value: Plist | undefined): readonly Plist[] =>
  Array.isArray(value) ? value.slice(0, FILES) : [];
const textOf = (value: Plist | undefined): string => (typeof value === 'string' ? value : '');

/** What a device wants to give, in our words. */
export function offerOf(value: Plist): Offer {
  const said = fieldsOf(value);
  const files = listOf(said.Files).map((file) => ({
    name: cleanName(textOf(fieldsOf(file).FileName)) || '?',
  }));
  const link = listOf(said.Items)
    .map(textOf)
    .find((item) => /^https?:\/\//i.test(item) && URL.canParse(item));
  return {
    from: {
      name: cleanName(textOf(said.SenderComputerName)) || '?',
      kind: kindOfModel(textOf(said.SenderModelName)),
    },
    files,
    ...(files.length === 0 && link !== undefined ? { link } : {}),
  };
}

/** The side of the protocol that is found, asked, and given the files. */
export async function serveAir(
  certificate: Certificate,
  desk: Desk,
): Promise<{ readonly port: number; readonly close: () => Promise<void> }> {
  /** Files are only taken over the line that the person has agreed to. */
  const agreed = new WeakMap<Socket, Taking>();
  const asking = new WeakSet<Socket>();
  const self = (): Plist => ({
    ReceiverComputerName: desk.name(),
    ReceiverModelName: MODEL,
  });
  const answer = (response: ServerResponse, code: number, value?: Plist): void => {
    const bytes = value === undefined ? Buffer.alloc(0) : writePlist(value);
    response.writeHead(code, { 'Content-Type': PLIST, 'Content-Length': bytes.length });
    response.end(bytes);
  };
  const ask = async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    const { socket } = request;
    const offer = offerOf(readPlist(await bodyOf(request)));
    if (asking.has(socket) || (offer.files.length === 0 && offer.link === undefined))
      return answer(response, 400);
    const gone = new AbortController();
    const left = (): void => gone.abort();
    socket.once('close', left);
    asking.add(socket);
    try {
      const taking = await desk.offer(offer, gone.signal);
      if (taking === null) return answer(response, 401);
      if (offer.link === undefined) agreed.set(socket, taking);
      else taking.done();
      answer(response, 200, self());
    } finally {
      asking.delete(socket);
      socket.off('close', left);
    }
  };
  const upload = async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    const taking = agreed.get(request.socket);
    if (!taking) return answer(response, 401);
    agreed.delete(request.socket);
    const packed = createGunzip();
    const stop = (): void => void request.destroy(new Error('It was stopped'));
    taking.signal.addEventListener('abort', stop, { once: true });
    try {
      // Some send the archive as it is.
      const first = await new Feed(request).split(2);
      const plain = first.head[0] !== 0x1f || first.head[1] !== 0x8b;
      const source = plain ? first.all : packed;
      const feeding = plain
        ? Promise.resolve()
        : (async () => {
            for await (const piece of first.all)
              if (!packed.write(piece))
                await new Promise<void>((resolve, reject) => {
                  packed.once('drain', resolve).once('error', reject).once('close', resolve);
                });
            packed.end();
          })();
      feeding.catch((error: unknown) =>
        packed.destroy(error instanceof Error ? error : new Error(String(error))),
      );
      await unpack(new Feed(source), async (path, { folder, size }, bytes) =>
        folder ? taking.folder(path) : taking.file(path, bytes, size),
      );
      taking.done();
      answer(response, 200);
    } catch (error) {
      taking.failed(error instanceof Error ? error.message : String(error));
      if (!response.headersSent && !request.destroyed) answer(response, 500);
    } finally {
      taking.signal.removeEventListener('abort', stop);
      packed.destroy();
    }
  };
  const server: Server = createServer({ key: certificate.key, cert: certificate.cert });
  server.requestTimeout = 0;
  server.on('request', (request: IncomingMessage, response: ServerResponse) => {
    const work = async (): Promise<void> => {
      const path = request.url?.split('?')[0];
      if (request.method !== 'POST') answer(response, 405);
      else if (path === '/Discover') {
        await bodyOf(request);
        answer(response, 200, {
          ...fieldsOf(self()),
          ReceiverMediaCapabilities: Uint8Array.from(ABILITIES),
        });
      } else if (path === '/Ask') await ask(request, response);
      else if (path === '/Upload') await upload(request, response);
      else answer(response, 404);
    };
    work().catch((error: unknown) => {
      desk.report(`AirDrop: ${String(error)}`);
      if (!response.headersSent) answer(response, 400);
    });
  });
  // A scan of the network is no reason to say anything.
  server.on('tlsClientError', () => undefined);
  server.on('error', (error) => desk.report(`AirDrop: ${String(error)}`));
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(PORT, '::', resolve);
  }).catch(
    () =>
      new Promise<void>((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, '::', resolve);
      }),
  );
  const { port } = server.address() as AddressInfo;
  return {
    port,
    close: async () => {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

/** The usual one, so that a rule of a firewall can name it. */
const PORT = 8771;
