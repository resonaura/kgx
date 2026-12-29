/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { MailBodies } from '../../programs/mail/host.js';
import type { Body } from '../../programs/mail/library/types.js';
import { sampleBody, sampleBytes } from '../../programs/mail/samples/index.js';

const BODIES = 'bodies';
const FILES = 'files';

function wait<Result>(request: IDBRequest<Result>): Promise<Result> {
  return new Promise((done, failed) => {
    request.addEventListener('success', () => done(request.result));
    request.addEventListener('error', () =>
      failed(request.error ?? new Error('The browser keeps nothing.')),
    );
  });
}

const isBody = (value: unknown): value is Body =>
  typeof value === 'object' && value !== null && 'text' in value && typeof value.text === 'string';

/** Keeps the texts and files of messages in the browser, beside those that are there at first. */
export function bodiesOnPage(): MailBodies {
  let opened: Promise<IDBDatabase> | null = null;
  const store = async (name: string, mode: IDBTransactionMode): Promise<IDBObjectStore> => {
    opened ??= (() => {
      const request = indexedDB.open('yuzu.mail.v1', 1);
      request.addEventListener('upgradeneeded', () => {
        request.result.createObjectStore(BODIES);
        request.result.createObjectStore(FILES);
      });
      return wait(request);
    })();
    try {
      return (await opened).transaction(name, mode).objectStore(name);
    } catch (error) {
      // The next time it is tried again.
      opened = null;
      throw error;
    }
  };
  /** Files of one message lie beside each other. */
  const filesOf = (id: string): IDBKeyRange => IDBKeyRange.bound(`${id}\n`, `${id}\n\uffff`);
  return {
    read: async ({ id }) => {
      const kept: unknown = await wait((await store(BODIES, 'readonly')).get(id));
      return isBody(kept) ? kept : sampleBody(id);
    },
    write: async (id, body) => {
      await wait((await store(BODIES, 'readwrite')).put(body, id));
    },
    file: async ({ id }, file) => {
      const kept: unknown = await wait((await store(FILES, 'readonly')).get(`${id}\n${file.id}`));
      return kept instanceof Uint8Array ? kept : sampleBytes(file.id);
    },
    putFile: async (id, file, bytes) => {
      await wait((await store(FILES, 'readwrite')).put(bytes, `${id}\n${file}`));
    },
    remove: async (ids) => {
      const bodies = await store(BODIES, 'readwrite');
      await Promise.all(ids.map((id) => wait(bodies.delete(id))));
      const files = await store(FILES, 'readwrite');
      await Promise.all(ids.map((id) => wait(files.delete(filesOf(id)))));
    },
    find: async (words, signal) => {
      const all = await store(BODIES, 'readonly');
      const wanted = words.toLowerCase().split(/\s+/);
      const found: string[] = [];
      return new Promise((done, failed) => {
        const request = all.openCursor();
        request.addEventListener('error', () => failed(request.error ?? new Error('Not read.')));
        request.addEventListener('success', () => {
          const cursor = request.result;
          if (!cursor || signal.aborted) return done(found);
          const body: unknown = cursor.value;
          const text = isBody(body) ? body.text.toLowerCase() : '';
          if (wanted.every((word) => text.includes(word))) found.push(String(cursor.key));
          cursor.continue();
        });
      });
    },
  };
}
