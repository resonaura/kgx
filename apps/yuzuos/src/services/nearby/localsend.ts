/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createSocket, type Socket } from 'node:dgram';
import { randomBytes } from 'node:crypto';
import { createServer as createSecure, Agent, request } from 'node:https';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { networkInterfaces } from 'node:os';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { TLSSocket } from 'node:tls';
import type { NearbyKind } from '@kgx/desktop';
import { fields, text } from '../bus.js';
import type { Certificate } from './certificate.js';
import { insidePath } from './cpio.js';
import { localIpv4s, probeLocalSendSubnet, registerDirect } from './localsend-net.js';
import {
  cleanName,
  DeclinedError,
  NearbyError,
  type Desk,
  type Found,
  type Outgoing,
  type Taking,
  type Way,
} from './way.js';

const GROUP = '224.0.0.167';
export const LOCALSEND_PORT = 53317;
const API = '/api/localsend/v2';
const AGAIN_MS = 5000;
/** One that has said nothing for so long is gone. */
const GONE_MS = 16_000;
const HELLO_MS = 3000;
const ASK_MS = 90_000;
const LARGEST = 4 * 1024 * 1024;
const FILES = 2000;

const KINDS: Readonly<Record<string, NearbyKind>> = {
  mobile: 'phone',
  desktop: 'computer',
  web: 'computer',
  headless: 'computer',
  server: 'computer',
};

interface Known extends Found {
  readonly port: number;
  readonly secure: boolean;
  readonly seen: number;
}

interface Session {
  readonly address: string;
  readonly taking: Taking;
  /** What is still to come: the token and the file of each. */
  readonly files: Map<
    string,
    { readonly token: string; readonly name: string; readonly size: number }
  >;
}

async function jsonOf(message: IncomingMessage): Promise<Readonly<Record<string, unknown>>> {
  const parts: Buffer[] = [];
  let length = 0;
  for await (const part of message) {
    parts.push(Buffer.from(part));
    length += part.length;
    if (length > LARGEST) throw new Error('The message is too long');
  }
  return fields(length === 0 ? {} : JSON.parse(Buffer.concat(parts).toString('utf8')));
}

const plainAddress = (address = ''): string => address.replace(/^::ffff:/, '');

export interface LocalSendOptions {
  readonly own: Certificate;
  readonly desk: Desk;
  /** For tests: another port, and no group. */
  readonly port?: number;
  readonly group?: boolean;
}

/** The protocol of LocalSend, version 2, as its authors have published it. */
export async function openLocalSend({
  own,
  desk,
  port = LOCALSEND_PORT,
  group = true,
}: LocalSendOptions): Promise<Way & { readonly meet: (from: string, said: unknown) => void }> {
  const known = new Map<string, Known>();
  const sessions = new Map<string, Session>();
  let shown = false;
  let looking = false;
  let timer: ReturnType<typeof setInterval> | undefined;
  let socket: Socket | undefined;

  const self = (announce?: boolean) => ({
    alias: desk.name(),
    version: '2.0',
    deviceModel: 'YuzuOS',
    deviceType: 'desktop',
    fingerprint: own.fingerprint,
    port,
    protocol: 'https',
    download: false,
    ...(announce === undefined ? {} : { announce }),
  });

  const meet = (from: string, said: unknown): void => {
    const { alias, fingerprint, deviceType, port: at, protocol } = fields(said);
    const [key, name] = [text(fingerprint), cleanName(text(alias))];
    if (key === '' || key === own.fingerprint || name === '' || key.length > 128) return;
    if (typeof at !== 'number' || !Number.isInteger(at) || at < 1 || at > 65535) return;
    const before = known.get(key);
    known.set(key, {
      key,
      name,
      kind: KINDS[text(deviceType)] ?? 'other',
      address: from,
      port: at,
      secure: protocol !== 'http',
      seen: Date.now(),
    });
    if (before?.name !== name || before.address !== from) desk.changed();
  };

  const say = (announce: boolean, to = GROUP, at = LOCALSEND_PORT): void => {
    if (!socket) return;
    const bytes = Buffer.from(JSON.stringify(self(announce)));
    const ifaces = localIpv4s();
    if (to === GROUP && ifaces.length > 0) {
      for (const addr of ifaces) {
        try {
          socket.setMulticastInterface(addr);
          socket.setMulticastTTL(16);
        } catch {
          // Best-effort interface selection.
        }
        socket.send(bytes, at, to, () => undefined);
      }
      return;
    }
    socket.send(bytes, at, to, (error) => {
      if (error) desk.report(`LocalSend: ${error.message}`);
    });
  };

  let scanningLan = false;
  const probeSubnet = async (): Promise<void> => {
    if (scanningLan || !group) return;
    scanningLan = true;
    try {
      await probeLocalSendSubnet(LOCALSEND_PORT, self(), meet, () => looking);
    } finally {
      scanningLan = false;
    }
  };

  const answer = (response: ServerResponse, code: number, value?: unknown): void => {
    response.writeHead(code, { 'Content-Type': 'application/json' });
    response.end(value === undefined ? '' : JSON.stringify(value));
  };

  const prepare = async (message: IncomingMessage, response: ServerResponse): Promise<void> => {
    if (sessions.size > 0) return answer(response, 409, { message: 'Blocked by another session' });
    const { info, files } = await jsonOf(message);
    const { alias, deviceType } = fields(info);
    const asked = Object.entries(fields(files))
      .slice(0, FILES)
      .flatMap(([id, file]) => {
        const { fileName, size } = fields(file);
        const name = text(fileName);
        return insidePath(name) === null || typeof size !== 'number' || !(size >= 0)
          ? []
          : [{ id, name, size }];
      });
    if (asked.length === 0) return answer(response, 400, { message: 'Nothing to take' });
    const gone = new AbortController();
    message.socket.once('close', () => gone.abort());
    const taking = await desk.offer(
      {
        from: { name: cleanName(text(alias)) || '?', kind: KINDS[text(deviceType)] ?? 'other' },
        files: asked.map(({ name, size }) => ({ name, size })),
      },
      gone.signal,
    );
    if (taking === null) return answer(response, 403, { message: 'Rejected' });
    const id = randomBytes(16).toString('hex');
    const session: Session = {
      address: plainAddress(message.socket.remoteAddress),
      taking,
      files: new Map(
        asked.map((file) => [file.id, { ...file, token: randomBytes(16).toString('hex') }]),
      ),
    };
    sessions.set(id, session);
    taking.signal.addEventListener('abort', () => sessions.delete(id), { once: true });
    answer(response, 200, {
      sessionId: id,
      files: Object.fromEntries([...session.files].map(([key, { token }]) => [key, token])),
    });
  };

  const upload = async (
    message: IncomingMessage,
    response: ServerResponse,
    query: URLSearchParams,
  ): Promise<void> => {
    const id = query.get('sessionId') ?? '';
    const session = sessions.get(id);
    const file = session?.files.get(query.get('fileId') ?? '');
    const path = file && insidePath(file.name);
    if (
      !session ||
      !file ||
      !path ||
      file.token !== query.get('token') ||
      session.address !== plainAddress(message.socket.remoteAddress)
    )
      return answer(response, 403, { message: 'Invalid token or address' });
    session.files.delete(query.get('fileId') ?? '');
    try {
      await session.taking.file(path, message, file.size);
      answer(response, 200);
      if (session.files.size > 0) return;
      sessions.delete(id);
      session.taking.done();
    } catch (error) {
      sessions.delete(id);
      session.taking.failed(error instanceof Error ? error.message : String(error));
      if (!response.headersSent) answer(response, 500, { message: 'Not saved' });
    }
  };

  const server = createSecure({ key: own.key, cert: own.cert });
  server.requestTimeout = 0;
  server.on('request', (message: IncomingMessage, response: ServerResponse) => {
    const work = async (): Promise<void> => {
      const url = new URL(message.url ?? '/', 'https://here');
      const path = url.pathname.slice(API.length);
      const post = message.method === 'POST';
      if (!url.pathname.startsWith(API)) return answer(response, 404);
      if (path === '/info') return answer(response, shown ? 200 : 403, shown ? self() : undefined);
      if (post && path === '/register') {
        meet(plainAddress(message.socket.remoteAddress), await jsonOf(message));
        return answer(response, 200, self());
      }
      if (post && path === '/prepare-upload' && shown) return prepare(message, response);
      if (post && path === '/upload') return upload(message, response, url.searchParams);
      if (post && path === '/cancel') {
        const id = url.searchParams.get('sessionId') ?? '';
        const session = sessions.get(id);
        if (session?.address === plainAddress(message.socket.remoteAddress)) {
          sessions.delete(id);
          session.taking.failed('The other person stopped it.');
        }
        return answer(response, 200);
      }
      return answer(response, 404);
    };
    work().catch((error: unknown) => {
      desk.report(`LocalSend: ${String(error)}`);
      if (!response.headersSent) answer(response, 400);
    });
  });
  server.on('tlsClientError', () => undefined);

  let running = false;
  const listen = async (): Promise<void> => {
    if (running) return;
    running = true;
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, '::', () => {
        server.off('error', reject);
        resolve();
      });
    });
    if (!group) return;
    const made = createSocket({ type: 'udp4', reuseAddr: true });
    made.on('error', (error) => desk.report(`LocalSend: ${error.message}`));
    made.on('message', (bytes, { address }) => {
      let said: unknown;
      try {
        said = JSON.parse(bytes.toString('utf8'));
      } catch {
        // Anybody can speak to the group in any language.
        return;
      }
      meet(address, said);
      const { announce, fingerprint, port: peerPort, protocol } = fields(said);
      if (announce === true && shown && fingerprint !== own.fingerprint) {
        say(false);
        const p = typeof peerPort === 'number' ? peerPort : LOCALSEND_PORT;
        void registerDirect(address, p, self(), meet, protocol !== 'http', 1500);
      }
    });
    await new Promise<void>((resolve) => made.bind(LOCALSEND_PORT, resolve));
    for (const rows of Object.values(networkInterfaces()))
      for (const { address, family, internal } of rows ?? []) {
        if (family !== 'IPv4' || internal) continue;
        try {
          made.addMembership(GROUP, address);
        } catch (error) {
          desk.report(`LocalSend: ${String(error)}`);
        }
      }
    socket = made;
  };
  const rest = async (): Promise<void> => {
    if (!running || shown || looking || sessions.size > 0) return;
    running = false;
    socket?.close();
    socket = undefined;
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  };

  const call = async (
    to: Known,
    path: string,
    send:
      | { readonly json: unknown }
      | { readonly body: () => AsyncIterable<Uint8Array>; readonly size: number },
    signal: AbortSignal,
    agent: Agent,
  ): Promise<{ readonly code: number; readonly value: Readonly<Record<string, unknown>> }> => {
    const json = 'json' in send ? Buffer.from(JSON.stringify(send.json)) : undefined;
    const response = await new Promise<IncomingMessage>((resolve, reject) => {
      const out = request({
        host: to.address,
        port: to.port,
        path: API + path,
        method: 'POST',
        rejectUnauthorized: false,
        agent,
        signal,
        headers: {
          'Content-Type': json ? 'application/json' : 'application/octet-stream',
          'Content-Length': json ? json.length : 'size' in send ? send.size : 0,
        },
      });
      out.once('response', resolve);
      out.once('error', reject);
      const write = (): void => {
        if (json) out.end(json);
        else if ('body' in send) pipeline(Readable.from(send.body()), out).catch(reject);
      };
      // The name of a device is its certificate: another one in its place gets nothing.
      out.once('socket', (line) => {
        const check = (): void => {
          const shows =
            line instanceof TLSSocket
              ? line.getPeerCertificate().fingerprint256?.replaceAll(':', '')
              : undefined;
          if (shows !== undefined && shows.toUpperCase() === to.key.toUpperCase()) write();
          else out.destroy(new NearbyError('This is another device than it says.'));
        };
        if (line instanceof TLSSocket && line.getPeerCertificate().fingerprint256) check();
        else line.once('secureConnect', check);
      });
    });
    const code = response.statusCode ?? 0;
    const type = response.headers['content-type'] ?? '';
    const value = type.includes('json') ? await jsonOf(response).catch(() => ({})) : {};
    response.resume();
    return { code, value };
  };

  const send = async (key: string, what: Outgoing): Promise<void> => {
    const to = known.get(key);
    if (!to) throw new NearbyError('The device is not there any more.');
    if (!to.secure) throw new NearbyError('The device takes files without a cipher only.');
    const agent = new Agent({ keepAlive: true, maxSockets: 1 });
    try {
      const files = what.files.filter(({ folder }) => !folder);
      const ids = files.map((_, index) => String(index));
      const json = {
        info: self(),
        files: Object.fromEntries(
          files.map(({ name, size, type }, index) => [
            ids[index],
            { id: ids[index], fileName: name, size, fileType: type },
          ]),
        ),
      };
      const waiting = AbortSignal.any([what.signal, AbortSignal.timeout(ASK_MS)]);
      let asked = await call(to, '/prepare-upload', { json }, waiting, agent);
      while (asked.code === 401) {
        const pin = await what.ask();
        if (pin === null) throw new DeclinedError();
        const path = `/prepare-upload?pin=${encodeURIComponent(pin)}`;
        asked = await call(to, path, { json }, waiting, agent);
      }
      if (asked.code === 403) throw new DeclinedError();
      if (asked.code === 409) throw new NearbyError('The device is busy with someone else.');
      if (asked.code === 429) throw new NearbyError('Too many wrong tries. Wait a little.');
      if (asked.code === 204) return what.agreed();
      if (asked.code !== 200) throw new NearbyError('The device did not take the question.');
      what.agreed();
      const session = encodeURIComponent(text(asked.value.sessionId));
      const tokens = fields(asked.value.files);
      const cancel = (): void => {
        const own = new Agent({ maxSockets: 1 });
        call(to, `/cancel?sessionId=${session}`, { json: {} }, AbortSignal.timeout(HELLO_MS), own)
          .catch((error: unknown) => desk.report(`LocalSend: ${String(error)}`))
          .finally(() => own.destroy());
      };
      what.signal.addEventListener('abort', cancel, { once: true });
      let total = 0;
      for (const [index, file] of files.entries()) {
        const token = text(tokens[ids[index] ?? '']);
        // The other person may take some of the files only.
        if (token === '') continue;
        const body = async function* () {
          for await (const piece of file.read()) {
            yield piece;
            total += piece.length;
            what.moved(total);
          }
        };
        const query = `sessionId=${session}&fileId=${ids[index]}&token=${encodeURIComponent(token)}`;
        const { code } = await call(
          to,
          `/upload?${query}`,
          { body, size: file.size },
          what.signal,
          agent,
        );
        if (code !== 200) throw new NearbyError('The device did not take the files.');
      }
      what.signal.removeEventListener('abort', cancel);
    } finally {
      agent.destroy();
    }
  };

  return {
    way: 'localsend',
    port,
    meet,
    show: async (on) => {
      shown = on;
      if (!on) return rest();
      await listen();
      if (group) say(true);
    },
    look: async (on) => {
      looking = on;
      clearInterval(timer);
      if (!on) return rest();
      await listen();
      if (!group) return;
      say(true);
      void probeSubnet();
      timer = setInterval(() => {
        say(true);
        for (const [key, { seen }] of known)
          if (Date.now() - seen > GONE_MS && known.delete(key)) desk.changed();
      }, AGAIN_MS);
    },
    found: () => [...known.values()],
    send,
    stop: async () => {
      [shown, looking] = [false, false];
      clearInterval(timer);
      sessions.clear();
      await rest();
    },
  };
}
