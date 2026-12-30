/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** What the thread of MapLibre finds of a browser. It has to come before the thread itself. */
import { keptFetch } from './kept.js';
import { Pixels } from './pixels.js';

class Scope {
  static [Symbol.hasInstance](value: unknown): boolean {
    return value === globalThis;
  }
}
const location = { href: 'file:///map', origin: 'file://', protocol: 'file:' };
Object.assign(globalThis, { WorkerGlobalScope: Scope, self: globalThis });
if (!('location' in globalThis) || globalThis.location === undefined)
  Object.assign(globalThis, { location });

export { keptFetch as fetch, Pixels as ImageData };
