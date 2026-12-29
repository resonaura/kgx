/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { connect as connectPlain } from 'node:net';
import type { Duplex } from 'node:stream';
import { connect as connectSecure } from 'node:tls';
import type { MailAccount } from '@kgx/desktop/programs';

export type Server = NonNullable<MailAccount['incoming']>;

/** How servers are reached. Tests have servers of their own behind it. */
export interface Dial {
  readonly open: (server: Server) => Promise<Duplex>;
  /** The same connection, but nobody reads along from here. */
  readonly secure: (line: Duplex, host: string) => Promise<Duplex>;
}

const WAIT = 20_000;

function ready(line: Duplex, event: string, host: string): Promise<Duplex> {
  return new Promise((done, failed) => {
    const timer = setTimeout(() => end(new Error(`${host} does not answer.`)), WAIT);
    const end = (error: Error): void => {
      clearTimeout(timer);
      line.destroy();
      failed(error);
    };
    line.once('error', end);
    line.once(event, () => {
      clearTimeout(timer);
      line.off('error', end);
      done(line);
    });
  });
}

/** The network. Certificates are checked: a server that cannot show who it is gets no password. */
export const network: Dial = {
  open: ({ host, port, secure }) =>
    secure === 'tls'
      ? ready(connectSecure({ host, port, servername: host }), 'secureConnect', host)
      : ready(connectPlain({ host, port }), 'connect', host),
  secure: (line, host) =>
    ready(connectSecure({ socket: line, servername: host }), 'secureConnect', host),
};
