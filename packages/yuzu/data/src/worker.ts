/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

// The thread of a program that waits for the disk in the place of its window.

import { parentPort, workerData } from 'node:worker_threads';
import { openCalendarData } from './calendar/data.js';
import { openNotesData } from './notes/data.js';
import { fields, type Answer } from './line/words.js';

const port = parentPort;
if (!port) throw new Error('This file runs in a thread of its own.');

const { kind, file, before, readOnly } = fields(workerData);
if (typeof file !== 'string') throw new Error('There is no such data.');
const place = { file, readOnly: readOnly === true };
const open = () => {
  if (kind === 'calendar') return openCalendarData(place);
  if (kind === 'notes')
    return openNotesData({ ...place, ...(typeof before === 'string' ? { before } : {}) });
  throw new Error('There is no such data.');
};
const data = open();
// What comes over the line has the types of the client, which is of the same version.
const methods: Readonly<Record<string, (...args: never[]) => unknown>> = {
  load: data.load,
  save: data.save,
  search: data.search,
  close: data.close,
};

const reply = (answer: Answer): void => port.postMessage(answer);
port.on('message', (ask: unknown) => {
  const { id, method, args } = fields(ask);
  if (typeof id !== 'number' || typeof method !== 'string') return;
  try {
    const run: unknown = Object.hasOwn(methods, method) ? methods[method] : undefined;
    if (typeof run !== 'function') throw new Error(`There is no ${method}.`);
    reply({ id, value: Reflect.apply(run, undefined, Array.isArray(args) ? args : []) });
  } catch (error) {
    reply({ id, error: error instanceof Error ? error.message : String(error) });
  }
  if (method === 'close') port.close();
});
port.postMessage({ ready: true, readOnly: data.readOnly });
