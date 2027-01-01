/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { vi } from 'vitest';
import type { Desk, Offer, OutFile, Outgoing, Taking } from '../../src/services/nearby/way.js';

export const outFile = (name: string, bytes: Buffer, cut = 1000): OutFile => ({
  name,
  folder: false,
  size: bytes.length,
  type: 'image/png',
  read: async function* () {
    for (let at = 0; at < bytes.length; at += cut) yield bytes.subarray(at, at + cut);
  },
});

export function outgoing(files: readonly OutFile[], over: Partial<Outgoing> = {}): Outgoing {
  return {
    files,
    signal: new AbortController().signal,
    code: vi.fn(),
    agreed: vi.fn(),
    moved: vi.fn(),
    ask: async () => null,
    ...over,
  };
}

/** A person who answers as they are told, and keeps in mind what came. */
export function person(agrees: boolean | (() => Promise<boolean>), signal?: AbortSignal) {
  const came: Record<string, Buffer | null> = {};
  const offers: Offer[] = [];
  const ends: string[] = [];
  const desk: Desk = {
    name: () => 'Тест Yuzu',
    changed: vi.fn(),
    report: vi.fn(),
    offer: async (offer) => {
      offers.push(offer);
      if (!(typeof agrees === 'boolean' ? agrees : await agrees())) return null;
      const taking: Taking = {
        signal: signal ?? new AbortController().signal,
        folder: async (path) => void (came[path.join('/')] = null),
        file: async (path, bytes) => {
          const parts: Uint8Array[] = [];
          for await (const piece of bytes) parts.push(Buffer.from(piece));
          came[path.join('/')] = Buffer.concat(parts);
        },
        done: () => ends.push('done'),
        failed: (problem) => ends.push(problem),
      };
      return taking;
    },
  };
  return { desk, came, offers, ends };
}
