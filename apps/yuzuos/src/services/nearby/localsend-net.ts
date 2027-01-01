/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { IncomingMessage } from 'node:http';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { networkInterfaces } from 'node:os';
import { fields } from '../bus.js';

const API = '/api/localsend/v2';
const LARGEST = 4 * 1024 * 1024;

export function localIpv4s(): string[] {
  const out: string[] = [];
  for (const rows of Object.values(networkInterfaces())) {
    for (const { address, family, internal } of rows ?? []) {
      if (family === 'IPv4' && !internal) out.push(address);
    }
  }
  return out;
}

async function readJson(message: IncomingMessage): Promise<Readonly<Record<string, unknown>>> {
  const parts: Buffer[] = [];
  let length = 0;
  for await (const part of message) {
    parts.push(Buffer.from(part));
    length += part.length;
    if (length > LARGEST) throw new Error('The message is too long');
  }
  return fields(length === 0 ? {} : JSON.parse(Buffer.concat(parts).toString('utf8')));
}

/** Direct HTTP/HTTPS `/register` reply & active LAN probe when router drops UDP multicast replies. */
export async function registerDirect(
  host: string,
  targetPort: number,
  selfInfo: object,
  meet: (from: string, said: unknown) => void,
  preferSecure = true,
  timeoutMs = 900,
): Promise<boolean> {
  const body = Buffer.from(JSON.stringify(selfInfo));
  const attempt = (secure: boolean): Promise<boolean> =>
    new Promise((resolve) => {
      const reqFn = secure ? httpsRequest : httpRequest;
      const req = reqFn(
        {
          host,
          port: targetPort,
          path: `${API}/register`,
          method: 'POST',
          ...(secure ? { rejectUnauthorized: false } : {}),
          timeout: timeoutMs,
          headers: { 'Content-Type': 'application/json', 'Content-Length': body.length },
        },
        (res) => {
          readJson(res)
            .then((reply) => {
              if ((res.statusCode ?? 0) >= 200 && (res.statusCode ?? 0) < 300) {
                meet(host, reply);
                resolve(true);
              } else {
                resolve(false);
              }
            })
            .catch(() => resolve(false));
        },
      );
      req.once('timeout', () => {
        req.destroy();
        resolve(false);
      });
      req.once('error', () => resolve(false));
      req.end(body);
    });
  return (await attempt(preferSecure)) || (await attempt(!preferSecure));
}

/** Fast bounded `/24` LAN HTTP/HTTPS LocalSend peer sweep (fallback when multicast is isolated). */
export async function probeLocalSendSubnet(
  targetPort: number,
  selfInfo: object,
  meet: (from: string, said: unknown) => void,
  isLooking: () => boolean,
): Promise<void> {
  const ownIps = localIpv4s();
  const targets: string[] = [];
  for (const ip of ownIps) {
    const parts = ip.split('.');
    if (parts.length !== 4) continue;
    const prefix = `${parts[0]}.${parts[1]}.${parts[2]}.`;
    const ownLast = Number(parts[3]);
    for (let last = 1; last <= 254; last += 1) {
      if (last !== ownLast) targets.push(`${prefix}${last}`);
    }
  }
  const CONCURRENCY = 48;
  for (let i = 0; i < targets.length && isLooking(); i += CONCURRENCY) {
    await Promise.all(
      targets
        .slice(i, i + CONCURRENCY)
        .map((ip) => registerDirect(ip, targetPort, selfInfo, meet, true, 650)),
    );
  }
}
