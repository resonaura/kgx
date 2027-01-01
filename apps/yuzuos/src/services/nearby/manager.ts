/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { randomBytes } from 'node:crypto';
import {
  createValue,
  isOver,
  isVisible,
  NEARBY_WAYS,
  readNearby,
  type NearbyPeer,
  type NearbyPort,
  type NearbyState,
  type NearbyTransfer,
  type NearbyWay,
  type NearbyWishes,
  type StorePort,
} from '@kgx/desktop';
import { openSaver, type Saver } from './save.js';
import {
  DeclinedError,
  NearbyError,
  type Desk,
  type Offer,
  type OutFile,
  type Taking,
  type Way,
} from './way.js';

/** Numbers on the screen need no more, and a program is told of each. */
const TELL_MS = 100;
const KEPT = 20;
/** Nobody is asked by many at once. */
const ASKING = 3;

export interface ManagerOptions {
  readonly store: StorePort;
  /** The name of the computer. */
  readonly computer: string;
  /** Where files go that come. */
  readonly folder: string;
  readonly gather: (paths: readonly string[]) => Promise<readonly OutFile[]>;
  /** Opens the ways there are. One that fails says why in a sentence. */
  readonly ways: Readonly<Record<NearbyWay, (desk: Desk) => Promise<Way>>>;
  /** Opens a page of the web that the person has agreed to. */
  readonly openLink: (link: string) => void;
  /** Asks the person for the code that the other device shows. */
  readonly askCode: (name: string) => Promise<string | null>;
  /** Tells over Bluetooth that someone wants to share. */
  readonly advertise?: () => Promise<() => void>;
  readonly blocked: () => Promise<boolean>;
  readonly unblock?: () => Promise<void>;
  readonly report: (message: string) => void;
}

interface Inside {
  readonly abort: AbortController;
  readonly answer?: (accept: boolean) => void;
}

/** One place for all the ways, so that a device is one device however it is reached. */
export function openNearby(options: ManagerOptions): {
  readonly port: NearbyPort;
  readonly resetDiscovery: () => void;
  readonly stop: () => Promise<void>;
} {
  const { store, computer, folder, report } = options;
  const read = (): NearbyWishes => {
    try {
      return readNearby(JSON.parse(store.load() ?? 'null'));
    } catch (error) {
      report(`Nearby: ${String(error)}`);
      return readNearby(null);
    }
  };
  const start = read();
  const value = createValue<NearbyState>({
    wishes: start,
    name: start.name || computer,
    missing: {},
    blocked: false,
    looking: false,
    peers: [],
    transfers: [],
  });
  const ways = new Map<NearbyWay, Way>();
  const inside = new Map<string, Inside>();
  const routes = new Map<string, Map<NearbyWay, string>>();
  let lookers = 0;
  let leaveAdvert: (() => void) | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let last = Promise.resolve();
  let stopped = false;

  const patch = (id: string, change: Partial<NearbyTransfer>): void =>
    value.set((now) => ({
      ...now,
      transfers: now.transfers.map((one) => (one.id === id ? { ...one, ...change } : one)),
    }));
  const add = (transfer: Omit<NearbyTransfer, 'id' | 'moved'>, made: Inside): string => {
    const id = randomBytes(8).toString('hex');
    inside.set(id, made);
    value.set((now) => ({
      ...now,
      transfers: [
        { ...transfer, id, moved: 0 },
        ...now.transfers.filter((one, index) => index < KEPT || !isOver(one)),
      ],
    }));
    return id;
  };
  const end = (id: string, change: Partial<NearbyTransfer>): void => {
    if (!inside.delete(id)) return;
    patch(id, change);
  };
  /** Tells how far it is, but not for each piece. */
  const mover = (id: string): ((bytes: number) => void) => {
    let told = 0;
    return (moved) => {
      const now = Date.now();
      if (now - told < TELL_MS || !inside.has(id)) return;
      told = now;
      patch(id, { moved });
    };
  };

  const peersNow = (): readonly NearbyPeer[] => {
    const peers = new Map<string, NearbyPeer>();
    routes.clear();
    for (const way of NEARBY_WAYS)
      for (const one of ways.get(way)?.found() ?? []) {
        // Only an address says for sure that two of them are one device.
        const id = one.address === undefined ? `${way}:${one.key}` : `at:${one.address}`;
        const same = peers.get(id);
        peers.set(id, {
          id,
          name: same?.name ?? one.name,
          kind: same && same.kind !== 'other' ? same.kind : one.kind,
          ways: [...(same?.ways ?? []), way],
        });
        routes.set(id, (routes.get(id) ?? new Map<NearbyWay, string>()).set(way, one.key));
      }
    return [...peers.values()].toSorted((a, b) => a.name.localeCompare(b.name));
  };
  const changed = (): void => {
    if (!stopped) value.set((now) => ({ ...now, peers: peersNow() }));
  };

  const offer = async (way: NearbyWay, said: Offer, gone: AbortSignal): Promise<Taking | null> => {
    const asking = value.state().transfers.filter(({ step }) => step === 'asking').length;
    if (asking >= ASKING || gone.aborted) return null;
    const abort = new AbortController();
    let settle: (accept: boolean) => void = () => undefined;
    const answer = new Promise<boolean>((resolve) => {
      settle = resolve;
    });
    const total = said.files.reduce((sum, { size = 0 }) => sum + size, 0);
    const id = add(
      {
        direction: 'in',
        peer: said.from,
        way,
        files: said.files,
        link: said.link,
        step: 'asking',
        total,
        code: said.code,
      },
      { abort, answer: settle },
    );
    const left = (): void => {
      end(id, { step: 'stopped' });
      settle(false);
    };
    gone.addEventListener('abort', left, { once: true });
    const agreed = await answer;
    gone.removeEventListener('abort', left);
    if (!agreed) {
      end(id, { step: 'declined' });
      return null;
    }
    patch(id, { step: 'moving' });
    const moved = mover(id);
    const saver: Saver = openSaver(folder, moved);
    return {
      signal: abort.signal,
      file: saver.file,
      folder: saver.folder,
      done: () => {
        if (said.link !== undefined) options.openLink(said.link);
        const size = value.state().transfers.find((one) => one.id === id)?.total ?? 0;
        end(id, { step: 'done', moved: size, saved: saver.saved() });
      },
      failed: (problem) => {
        report(`Nearby, ${way}: ${problem}`);
        saver.drop().catch((error: unknown) => report(String(error)));
        end(id, {
          step: abort.signal.aborted ? 'stopped' : 'failed',
          problem: abort.signal.aborted ? undefined : 'Not everything has come.',
          saved: saver.saved(),
        });
      },
    };
  };

  /** One change after another, as opening and closing takes time. */
  const then = (step: () => Promise<void>): void => {
    last = last.then(step).catch((error: unknown) => report(`Nearby: ${String(error)}`));
  };
  const settle = async (): Promise<void> => {
    clearTimeout(retry);
    const { wishes } = value.state();
    const now = Date.now();
    const shown = !stopped && isVisible(wishes, now);
    const looking = !stopped && lookers > 0;
    clearTimeout(timer);
    if (wishes.visible === 'while' && !stopped) {
      const left = (wishes.until ?? 0) - now;
      if (left > 0) timer = setTimeout(() => then(settle), left);
      else change({ visible: 'off' });
    }
    const missing: Partial<Record<NearbyWay, string>> = {};
    for (const way of NEARBY_WAYS) {
      const on = wishes.ways[way];
      try {
        if (!ways.has(way) && on && (shown || looking))
          ways.set(
            way,
            await options.ways[way]({
              name: () => value.state().name,
              offer: (said, gone) => offer(way, said, gone),
              changed,
              report,
            }),
          );
        const active = ways.get(way);
        if (active) {
          try {
            await active.show(on && shown);
          } finally {
            // A failed announcement must not prevent outgoing discovery.
            await active.look(on && looking);
          }
        }
      } catch (error) {
        report(`Nearby, ${way}: ${String(error)}`);
        missing[way] =
          error instanceof NearbyError ? error.message : 'This does not work on this computer.';
      }
    }
    if (!stopped && (shown || looking) && missing.air)
      retry = setTimeout(() => then(settle), 10_000);
    if (looking && !leaveAdvert && options.advertise && (wishes.ways.air || wishes.ways.quick))
      leaveAdvert = await options.advertise().catch((error: unknown) => {
        report(`Nearby: ${String(error)}`);
        return undefined;
      });
    else if (!looking) {
      leaveAdvert?.();
      leaveAdvert = undefined;
    }
    const blocked = shown && (await options.blocked());
    value.set((state) => ({ ...state, missing, blocked, looking, peers: peersNow() }));
  };
  const change = (wanted: Partial<NearbyWishes>): void => {
    const before = value.state();
    const wishes = readNearby({ ...before.wishes, ...wanted });
    store.save(JSON.stringify(wishes));
    const name = wishes.name || computer;
    value.set((now) => ({ ...now, wishes, name }));
    // Others were told the old name.
    if (name !== before.name)
      then(async () => {
        for (const way of ways.values()) await way.show(false);
      });
    then(settle);
  };

  const send = (peer: string, paths: readonly string[]): void => {
    const to = value.state().peers.find(({ id }) => id === peer);
    const route = routes.get(peer);
    const way = to?.ways[0];
    const key = way && route?.get(way);
    if (!to || !way || key === undefined || paths.length === 0) return;
    const abort = new AbortController();
    const names = paths.map((path) => ({ name: path.split('/').at(-1) ?? path }));
    const id = add(
      {
        direction: 'out',
        peer: { name: to.name, kind: to.kind },
        way,
        files: names,
        step: 'waiting',
        total: 0,
      },
      { abort },
    );
    const work = async (): Promise<void> => {
      const files = await options.gather(paths);
      const total = files.reduce((sum, { size }) => sum + size, 0);
      patch(id, { total });
      await ways.get(way)?.send(key, {
        files,
        signal: abort.signal,
        code: (code) => patch(id, { code }),
        agreed: () => patch(id, { step: 'moving' }),
        moved: mover(id),
        ask: () => options.askCode(to.name),
      });
      end(id, { step: 'done', moved: total });
    };
    work().catch((error: unknown) => {
      if (abort.signal.aborted) return end(id, { step: 'stopped' });
      if (error instanceof DeclinedError) return end(id, { step: 'declined' });
      report(`Nearby, ${way}: ${String(error)}`);
      end(id, {
        step: 'failed',
        problem: error instanceof NearbyError ? error.message : 'The device cannot be reached.',
      });
    });
  };

  then(settle);
  const { unblock } = options;
  return {
    resetDiscovery: () => {
      if (stopped) return;
      then(async () => {
        // A new mDNS daemon owns none of the old entry groups or browser paths.
        for (const key of ['air', 'quick'] as const) {
          const way = ways.get(key);
          ways.delete(key);
          await way?.stop().catch((error: unknown) => report(`Nearby, ${key}: ${String(error)}`));
        }
        await settle();
      });
    },
    port: {
      state: value.state,
      subscribe: value.subscribe,
      look: () => {
        lookers += 1;
        if (lookers === 1) then(settle);
        let over = false;
        return () => {
          if (over) return;
          over = true;
          lookers -= 1;
          if (lookers === 0) then(settle);
        };
      },
      send,
      answer: (id, accept) => inside.get(id)?.answer?.(accept),
      drop: (id) => {
        const one = inside.get(id);
        if (!one) {
          value.set((now) => ({ ...now, transfers: now.transfers.filter((t) => t.id !== id) }));
          return;
        }
        one.answer?.(false);
        one.abort.abort();
        end(id, { step: 'stopped' });
      },
      change,
      ...(unblock
        ? {
            unblock: async () => {
              await unblock();
              then(settle);
            },
          }
        : {}),
    },
    stop: async () => {
      stopped = true;
      clearTimeout(retry);
      clearTimeout(timer);
      for (const one of inside.values()) one.abort.abort();
      then(settle);
      await last;
      for (const way of ways.values())
        await way.stop().catch((error: unknown) => report(`Nearby: ${String(error)}`));
    },
  };
}
