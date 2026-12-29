/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { existsSync } from 'node:fs';
import { request } from 'node:http';
import { field, readIpp, writeIpp, type Answer, type Asked } from './ipp.js';

const SOCKETS = ['/run/cups/cups.sock', '/var/run/cups/cups.sock', '/private/var/run/cupsd'];
const PATIENCE = 20_000;
const MOST = 32 * 1024 * 1024;
export const NO_SERVICE = 'This computer has no printing service.';
const FORBIDDEN = 'You are not allowed to change the printers of this computer.';

/** The words of the service are for those who look into it; the person gets one that helps. */
const WHY: Readonly<Record<number, string>> = {
  0x0401: FORBIDDEN,
  0x0402: FORBIDDEN,
  0x0403: FORBIDDEN,
  0x0404: 'The printer cannot do this now.',
  0x0406: 'This print job is not there any more.',
  0x040a: 'The printer does not take this kind of document.',
  0x0506: 'This printer does not take new jobs.',
};

/** The printing service of the computer. It is spoken to through a file that only this computer has. */
export class PrintServer {
  private id = 0;

  constructor(
    private readonly user: string,
    /** Only tests have one of their own. */
    private readonly socket = SOCKETS.find((one) => existsSync(one)),
  ) {}

  /** A printer or a job by its name, as the service calls them. */
  static uri(path: string): string {
    return `ipp://localhost${path}`;
  }

  async ask(path: string, asked: Asked): Promise<Answer> {
    this.id = (this.id % 0x7fffffff) + 1;
    const [target, ...rest] = asked.fields;
    const body = writeIpp(
      {
        ...asked,
        // The target is to follow the language at once.
        fields: [
          ...(target ? [target] : []),
          field('name', 'requesting-user-name', this.user),
          ...rest,
        ],
      },
      this.id,
    );
    let { status, bytes, asks } = await this.send(path, body);
    // The service sees by itself who is at the other end of the file.
    if (status === 401 && /peercred/i.test(asks))
      ({ status, bytes, asks } = await this.send(path, body, `PeerCred ${this.user}`));
    if (status === 401 || status === 403) throw new Error(FORBIDDEN);
    if (status !== 200) throw new Error(`${NO_SERVICE} (${status})`);
    const answer = readIpp(bytes);
    if (answer.status >= 0x0400) {
      const said = answer.groups[0]?.facts.text('status-message');
      throw new Error(WHY[answer.status] ?? (said || 'The printing service refused this.'), {
        cause: answer.status,
      });
    }
    return answer;
  }

  private send(
    path: string,
    body: Uint8Array,
    authorization?: string,
  ): Promise<{ status: number; bytes: Uint8Array; asks: string }> {
    const { socket } = this;
    if (socket === undefined) return Promise.reject(new Error(NO_SERVICE));
    return new Promise((resolve, reject) => {
      const fail = (error: Error): void => reject(new Error(NO_SERVICE, { cause: error }));
      const asking = request(
        {
          socketPath: socket,
          path,
          method: 'POST',
          headers: {
            Host: 'localhost',
            'Content-Type': 'application/ipp',
            'Content-Length': body.length,
            ...(authorization ? { Authorization: authorization } : {}),
          },
          timeout: PATIENCE,
        },
        (answer) => {
          const parts: Uint8Array[] = [];
          let size = 0;
          answer.on('data', (part: Uint8Array) => {
            size += part.length;
            if (size > MOST) answer.destroy(new Error('The answer is too long.'));
            else parts.push(part);
          });
          answer.once('error', fail);
          answer.once('end', () => {
            const asks = answer.headers['www-authenticate'] ?? '';
            resolve({ status: answer.statusCode ?? 0, bytes: Buffer.concat(parts), asks });
          });
        },
      );
      asking.once('timeout', () => asking.destroy(new Error('No answer.')));
      asking.once('error', fail);
      asking.end(body);
    });
  }
}
