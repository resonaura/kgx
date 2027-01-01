/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createValue, NEARBY, readNearby, type NearbyPort, type NearbyState } from '@kgx/desktop';
import type { IpcService, Plain } from '@kgx/yuzu-host';
import { appIdOf } from '../../programs/names.js';
import { fields, text, texts } from '../bus.js';

const topic = 'yuzu.nearby.v1';
const shell = 'shell';
/** A program says again that it is there, for one that crashed says nothing. */
const ALIVE_MS = 20_000;
type Report = (message: string) => void;

const plain = (value: object): Plain => JSON.parse(JSON.stringify(value));

/** The shell shares; the programs of the system see it and ask for it. */
export function offerNearby(ipc: IpcService, port: NearbyPort, report: Report): () => void {
  const allowed = new Set([appIdOf('files'), appIdOf('settings')]);
  const clients = new Set<string>();
  const lookers = new Map<
    string,
    { readonly stop: () => void; readonly late: ReturnType<typeof setTimeout> }
  >();
  const rest = (from: string): void => {
    const one = lookers.get(from);
    clearTimeout(one?.late);
    one?.stop();
    lookers.delete(from);
  };
  const tell = (to: string): void => {
    ipc
      .send(to, topic, plain(port.state()))
      .then((heard) => {
        if (heard) return;
        clients.delete(to);
        rest(to);
      })
      .catch((error: unknown) => report(`Nearby: ${String(error)}`));
  };
  const stops = [
    ipc.on(topic, ({ from, data }) => {
      if (!allowed.has(from)) return;
      const { op, id, files, accept, wishes } = fields(data);
      if (op === 'read') {
        clients.add(from);
        tell(from);
      } else if (op === 'look') {
        const stop = lookers.get(from)?.stop ?? port.look();
        clearTimeout(lookers.get(from)?.late);
        lookers.set(from, { stop, late: setTimeout(() => rest(from), ALIVE_MS * 2) });
      } else if (op === 'rest') rest(from);
      else if (op === 'send') port.send(text(id), texts(files));
      else if (op === 'answer') port.answer(text(id), accept === true);
      else if (op === 'drop') port.drop(text(id));
      else if (op === 'change')
        port.change(readNearby({ ...port.state().wishes, ...fields(wishes) }));
      else if (op === 'unblock')
        port.unblock?.().catch((error: unknown) => report(`Nearby: ${String(error)}`));
    }),
    port.subscribe(() => clients.forEach(tell)),
  ];
  return () => {
    for (const from of lookers.keys()) rest(from);
    stops.forEach((stop) => stop());
  };
}

const EMPTY: NearbyState = {
  wishes: NEARBY,
  name: '',
  missing: {},
  blocked: false,
  looking: false,
  peers: [],
  transfers: [],
};
const isState = (value: unknown): value is NearbyState => {
  const { peers, transfers, wishes, missing } = fields(value);
  return (
    Array.isArray(peers) &&
    Array.isArray(transfers) &&
    typeof wishes === 'object' &&
    typeof missing === 'object'
  );
};

export function borrowNearby(
  ipc: IpcService,
  report: Report,
): { readonly port: NearbyPort; readonly stop: () => void } {
  const value = createValue<NearbyState>(EMPTY);
  const say = (data: object): void => {
    ipc
      .send(shell, topic, plain(data))
      .catch((error: unknown) => report(`Nearby: ${String(error)}`));
  };
  const leave = ipc.on(topic, ({ from, data }) => {
    if (from === shell && isState(data)) value.set(() => data);
  });
  let lookers = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  say({ op: 'read' });
  const rest = (): void => {
    clearInterval(timer);
    say({ op: 'rest' });
  };
  return {
    port: {
      state: value.state,
      subscribe: value.subscribe,
      look: () => {
        lookers += 1;
        if (lookers === 1) {
          say({ op: 'look' });
          timer = setInterval(() => say({ op: 'look' }), ALIVE_MS);
        }
        let over = false;
        return () => {
          if (over) return;
          over = true;
          lookers -= 1;
          if (lookers === 0) rest();
        };
      },
      send: (id, files) => say({ op: 'send', id, files }),
      answer: (id, accept) => say({ op: 'answer', id, accept }),
      drop: (id) => say({ op: 'drop', id }),
      change: (wishes) => say({ op: 'change', wishes }),
      unblock: async () => say({ op: 'unblock' }),
    },
    stop: () => {
      if (lookers > 0) rest();
      leave();
    },
  };
}
