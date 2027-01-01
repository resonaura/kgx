/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Announcer, Nearby } from '../avahi.js';
import type { Certificate } from '../certificate.js';
import { kindOfModel, NearbyError, type Desk, type Found, type Way } from '../way.js';
import { discover, sendAir } from './client.js';
import { serveAir } from './server.js';
import { AIR, FLAGS } from './words.js';

/** Those that did not want to be found are asked again after a while. */
const AGAIN_MS = 10_000;

/**
 * The protocol of AirDrop. It goes over every network that both are in. Telephones of Apple only
 * use a radio link of their own, so they are reached where the system gives that link an interface.
 */
export async function openAir(desk: Desk, network: Announcer, own: Certificate): Promise<Way> {
  const id = own.fingerprint.slice(0, 12).toLowerCase();
  let server: Awaited<ReturnType<typeof serveAir>> | undefined;
  let leaveShow: (() => Promise<void>) | undefined;
  let leaveBrowse: (() => void) | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;
  let all: readonly Nearby[] = [];
  const known = new Map<string, Found & Pick<Nearby, 'port'>>();
  let generation = 0;
  const asking = new Map<string, symbol>();
  const keyOf = (one: Nearby) => JSON.stringify([one.instance, one.address, one.port]);
  const current = (one: Nearby) => all.some((item) => keyOf(item) === keyOf(one));
  const ask = async (one: Nearby): Promise<void> => {
    const key = keyOf(one);
    if (asking.has(key)) return;
    const request = Symbol();
    asking.set(key, request);
    try {
      const who = await discover(one, own);
      if (!who || asking.get(key) !== request || !current(one) || known.has(one.instance)) return;
      known.set(one.instance, {
        key: one.instance,
        name: who.name,
        kind: kindOfModel(who.model),
        address: one.address,
        port: one.port,
      });
      desk.changed();
    } catch (error) {
      if (asking.get(key) === request) desk.report(`AirDrop discovery: ${String(error)}`);
    } finally {
      if (asking.get(key) === request) asking.delete(key);
    }
  };
  const askAll = (): void => {
    for (const one of all) if (!known.has(one.instance)) void ask(one);
  };
  const hide = async (): Promise<void> => {
    const [leave, serving] = [leaveShow, server];
    leaveShow = undefined;
    server = undefined;
    try {
      await leave?.();
    } finally {
      await serving?.close();
    }
  };
  const look = async (on: boolean): Promise<void> => {
    if (on && leaveBrowse) return;
    const cycle = ++generation;
    if (!on) {
      leaveBrowse?.();
      leaveBrowse = undefined;
      clearInterval(timer);
      all = [];
      asking.clear();
      known.clear();
      return;
    }
    const leave = await network.browse(AIR, (now) => {
      if (cycle !== generation) return;
      all = now.filter(({ instance }) => instance.toLowerCase() !== id);
      const active = new Set(all.map(keyOf));
      for (const key of asking.keys()) if (!active.has(key)) asking.delete(key);
      let changed = false;
      for (const [key, peer] of known)
        if (
          !all.some(
            ({ instance, address, port }) =>
              instance === key && address === peer.address && port === peer.port,
          )
        ) {
          known.delete(key);
          changed = true;
        }
      if (changed) desk.changed();
      askAll();
    });
    if (cycle !== generation) return leave();
    leaveBrowse = leave;
    timer = setInterval(askAll, AGAIN_MS);
  };
  return {
    way: 'air',
    get port() {
      return server?.port;
    },
    show: async (on) => {
      if (on === (server !== undefined)) return;
      if (!on) return hide();
      const next = await serveAir(own, desk);
      try {
        leaveShow = await network.publish(AIR, id, next.port, { flags: FLAGS });
        server = next;
      } catch (error) {
        await next.close();
        throw error;
      }
    },
    look,
    found: () => [...known.values()],
    send: async (key, what) => {
      const to = known.get(key);
      if (!to?.address) throw new NearbyError('The device is not there any more.');
      await sendAir({ address: to.address, port: to.port }, own, { id, name: desk.name() }, what);
    },
    stop: async () => {
      await look(false);
      await hide();
    },
  };
}
