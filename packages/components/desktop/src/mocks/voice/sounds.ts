/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { SoundFiles } from '../../programs/voice/index.js';

const STORE = 'sounds';

function wait<Result>(request: IDBRequest<Result>): Promise<Result> {
  return new Promise((done, failed) => {
    request.onsuccess = () => done(request.result);
    request.onerror = () => failed(request.error ?? new Error('The browser keeps nothing.'));
  });
}

/** Keeps sounds in the browser; `first` gives those that are there without being kept. */
export function soundsOnPage(first: (id: string) => Uint8Array | null): SoundFiles {
  let opened: Promise<IDBDatabase> | null = null;
  const store = async (mode: IDBTransactionMode): Promise<IDBObjectStore> => {
    opened ??= (() => {
      const request = indexedDB.open('yuzu.voice.v1', 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE);
      return wait(request);
    })();
    try {
      return (await opened).transaction(STORE, mode).objectStore(STORE);
    } catch (error) {
      // The next time it is tried again.
      opened = null;
      throw error;
    }
  };
  return {
    read: async (id) => {
      const kept: unknown = await wait((await store('readonly')).get(id));
      return kept instanceof Uint8Array ? kept : first(id);
    },
    write: async (id, bytes) => {
      await wait((await store('readwrite')).put(bytes, id));
    },
    remove: async (id) => {
      await wait((await store('readwrite')).delete(id));
    },
  };
}
