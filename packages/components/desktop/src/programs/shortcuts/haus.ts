/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { phrase } from '../../locale/phrase.js';
import { Trouble } from './actions/types.js';
import type { Json } from './engine/items.js';
import type { Choice, ShortcutsHost, Switch } from './host.js';

export interface Thing extends Choice {
  /** What of it can be turned on and off, by the part of the device that has it. */
  readonly parts: readonly { readonly endpoint: string; readonly capability: string }[];
}

const fields = (value: unknown): Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null ? Object.fromEntries(Object.entries(value)) : {};
const list = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);
const text = (value: unknown): string => (typeof value === 'string' ? value : '');

const PRIVATE =
  /^(localhost|.+\.(local|lan|home|internal|home\.arpa)|127(\.\d+){3}|10(\.\d+){3}|192\.168(\.\d+){2}|172\.(1[6-9]|2\d|3[01])(\.\d+){2}|\[(::1|f[cd][0-9a-f:]*|fe80[0-9a-f:]*)\])$/i;

/**
 * The address of a hub as it is used, or null. Without encryption the key would be read on its way
 * through foreign networks, so plain addresses are only those at home.
 */
export function hubAddress(written: string): string | null {
  const wanted = written.trim();
  if (wanted === '') return null;
  try {
    const url = new URL(/^https?:\/\//i.test(wanted) ? wanted : `http://${wanted}`);
    if (url.username !== '' || url.password !== '') return null;
    if (url.protocol === 'http:' && !PRIVATE.test(url.hostname)) return null;
    return url.origin;
  } catch {
    // Not an address.
    return null;
  }
}

/** A hub of Haus, asked by the interface that it has for everybody. */
export class Haus {
  constructor(
    private readonly host: Pick<ShortcutsHost, 'web' | 'key'>,
    private readonly address: () => string,
  ) {}

  get known(): boolean {
    return hubAddress(this.address()) !== null;
  }

  private async call(path: string, signal: AbortSignal, body?: Json): Promise<unknown> {
    const origin = hubAddress(this.address());
    const key = await this.host.key.read();
    if (origin === null || !key)
      throw new Trouble('Set up your Haus hub in the settings of Shortcuts first.');
    const answer = await this.host.web(
      {
        url: `${origin}/api/${path}`,
        method: body === undefined ? 'GET' : 'POST',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      },
      signal,
    );
    if (answer.status === 401 || answer.status === 403)
      throw new Trouble('The Haus hub does not accept this key.');
    if (answer.status === 404) throw new Trouble('The Haus hub does not have this any more.');
    if (answer.status >= 400)
      throw new Trouble(phrase('The server answered with {status}.', { status: answer.status }));
    const said = new TextDecoder().decode(answer.bytes);
    try {
      const value: unknown = said === '' ? null : JSON.parse(said);
      return value;
    } catch {
      throw new Trouble('This address does not answer as a Haus hub does.');
    }
  }

  async scenes(signal: AbortSignal): Promise<readonly Choice[]> {
    const { scenes } = fields(await this.call('scenes', signal));
    return list(scenes).flatMap((value) => {
      const { id, name } = fields(value);
      return text(id) === '' ? [] : [{ id: text(id), name: text(name) || text(id) }];
    });
  }
  async activate(scene: string, signal: AbortSignal): Promise<void> {
    await this.call(`scenes/${encodeURIComponent(scene)}/activate`, signal, {});
  }

  async things(signal: AbortSignal): Promise<readonly Thing[]> {
    const { devices } = fields(await this.call('devices', signal));
    return list(devices).flatMap((value) => {
      const { id, name, endpoints } = fields(value);
      const parts = list(endpoints).flatMap((one) => {
        const end = fields(one);
        return list(end.capabilities).flatMap((each) => {
          const { id: capability, operations } = fields(each);
          return text(capability) !== '' && list(operations).includes('turn_on')
            ? [{ endpoint: text(end.id), capability: text(capability) }]
            : [];
        });
      });
      return text(id) === '' ? [] : [{ id: text(id), name: text(name) || text(id), parts }];
    });
  }

  /** Turns every part of a device that can be. */
  async turn(thing: string, to: Switch, signal: AbortSignal): Promise<void> {
    const found = (await this.things(signal)).find(
      ({ id, name }) => id === thing || name === thing,
    );
    if (!found) throw new Trouble('The Haus hub does not have this any more.');
    if (found.parts.length === 0)
      throw new Trouble(phrase('“{name}” cannot be turned on and off.', { name: found.name }));
    for (const { endpoint, capability } of found.parts) {
      await this.call(`devices/${encodeURIComponent(found.id)}/command`, signal, {
        endpointId: endpoint,
        capability,
        command: to === 'toggle' ? 'toggle' : `turn_${to}`,
        parameters: {},
      });
    }
  }
}
