/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createValue } from '../core/value.js';
import {
  NEARBY,
  readNearby,
  type NearbyPeer,
  type NearbyPort,
  type NearbyState,
  type NearbyTransfer,
} from './port.js';

const DEMO_PEERS: readonly NearbyPeer[] = [
  { id: 'demo-phone', name: 'Studio Phone', kind: 'phone', ways: ['air', 'localsend'] },
  { id: 'demo-tablet', name: 'Desk Tablet', kind: 'tablet', ways: ['quick', 'localsend'] },
  { id: 'demo-laptop', name: 'Studio Laptop', kind: 'computer', ways: ['air', 'localsend', 'bluetooth'] },
];

/** Browser-only mock Nearby port for interactive testing without a Linux host. */
export function createMockNearby(): NearbyPort {
  const store = createValue<NearbyState>({
    wishes: NEARBY,
    name: 'YuzuOS',
    missing: {},
    blocked: false,
    looking: false,
    peers: [],
    transfers: [],
  });
  let lookers = 0;
  let seq = 0;
  const timers = new Map<string, ReturnType<typeof setInterval>>();

  const patchTransfer = (id: string, change: Partial<NearbyTransfer>): void =>
    store.set((s) => ({
      ...s,
      transfers: s.transfers.map((tr) => (tr.id === id ? { ...tr, ...change } : tr)),
    }));

  return {
    state: store.state,
    subscribe: store.subscribe,
    look: () => {
      lookers += 1;
      if (lookers === 1) {
        store.set((s) => ({ ...s, looking: true, peers: DEMO_PEERS }));
      }
      let done = false;
      return () => {
        if (done) return;
        done = true;
        lookers = Math.max(0, lookers - 1);
        if (lookers === 0) store.set((s) => ({ ...s, looking: false, peers: [] }));
      };
    },
    send: (peerId, files) => {
      const peer = store.state().peers.find((p) => p.id === peerId);
      if (!peer || files.length === 0) return;
      const id = `demo-tr-${++seq}`;
      const total = files.length * 1024 * 512;
      const transfer: NearbyTransfer = {
        id,
        direction: 'out',
        peer: { name: peer.name, kind: peer.kind },
        way: peer.ways[0] ?? 'localsend',
        files: files.map((f) => ({ name: f.split('/').at(-1) || f, size: 1024 * 512 })),
        step: 'moving',
        moved: 0,
        total,
      };
      store.set((s) => ({ ...s, transfers: [transfer, ...s.transfers].slice(0, 20) }));
      let moved = 0;
      const timer = setInterval(() => {
        moved = Math.min(total, moved + total / 4);
        if (moved >= total) {
          clearInterval(timer);
          timers.delete(id);
          patchTransfer(id, { moved: total, step: 'done' });
        } else {
          patchTransfer(id, { moved });
        }
      }, 250);
      timers.set(id, timer);
    },
    answer: (id, accept) => {
      patchTransfer(id, { step: accept ? 'done' : 'declined' });
    },
    drop: (id) => {
      const timer = timers.get(id);
      if (timer) {
        clearInterval(timer);
        timers.delete(id);
      }
      const existing = store.state().transfers.find((tr) => tr.id === id);
      if (existing && (existing.step === 'waiting' || existing.step === 'moving')) {
        patchTransfer(id, { step: 'stopped' });
      } else {
        store.set((s) => ({ ...s, transfers: s.transfers.filter((tr) => tr.id !== id) }));
      }
    },
    change: (patch) => {
      store.set((s) => {
        const wishes = readNearby({ ...s.wishes, ...patch });
        return { ...s, wishes, name: wishes.name || 'YuzuOS' };
      });
    },
  };
}
