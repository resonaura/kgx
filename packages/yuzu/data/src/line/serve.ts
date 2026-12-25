/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { parentPort } from 'node:worker_threads';
import { fields, type Answer } from './words.js';

/** Answers from a thread what the other end of `connect` asks. `close` ends the thread. */
export function serve(
  methods: Readonly<Record<string, (...args: never[]) => unknown>>,
  readOnly?: string,
): void {
  const port = parentPort;
  if (!port) throw new Error('This file runs in a thread of its own.');
  const reply = (answer: Answer): void => port.postMessage(answer);
  const run = async (method: string, args: unknown): Promise<unknown> => {
    const known: unknown = Object.hasOwn(methods, method) ? methods[method] : undefined;
    if (typeof known !== 'function') throw new Error(`There is no ${method}.`);
    return Reflect.apply(known, undefined, Array.isArray(args) ? args : []);
  };
  port.on('message', (ask: unknown) => {
    const { id, method, args } = fields(ask);
    if (typeof id !== 'number' || typeof method !== 'string') return;
    void run(method, args)
      .then(
        (value) => reply({ id, value }),
        (error: unknown) =>
          reply({ id, error: error instanceof Error ? error.message : String(error) }),
      )
      .finally(() => {
        if (method === 'close') port.close();
      });
  });
  port.postMessage({ ready: true, readOnly });
}
