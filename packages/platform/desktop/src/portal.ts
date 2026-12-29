/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { DBusConnection } from './dbus/bus.js';
import { DBusError } from './dbus/objects.js';
import { Variant } from './dbus/wire.js';
import type { SaveFileOptions } from './dialogs.js';

const NAME = 'org.freedesktop.portal.Desktop';
const REQUEST = 'org.freedesktop.portal.Request';

/** The desktop has no portal for what is asked. */
export class NoPortalError extends Error {
  override readonly name = 'NoPortalError';
}

const bytes = (text: string): readonly number[] => [...Buffer.from(`${text}\0`)];
/** `*.[pP][nN][gG]`: a portal tells large letters from small ones. */
const patternOf = (extension: string): string =>
  `*.${[...extension.replace(/^\./, '')]
    .map((letter) => {
      const [small, large] = [letter.toLowerCase(), letter.toUpperCase()];
      return small === large ? letter : `[${small}${large}]`;
    })
    .join('')}`;

interface Question {
  readonly face: string;
  readonly member: string;
  /** What comes before the options. */
  readonly signature: string;
  readonly body: readonly unknown[];
  readonly options?: readonly (readonly [string, Variant])[];
  /** Said where the desktop has none. */
  readonly missing: string;
}

/** Asks a portal and waits for the person. Null when they have changed their mind. */
async function ask(
  connect: () => Promise<DBusConnection>,
  { face, member, signature, body, options = [], missing }: Question,
): Promise<ReadonlyMap<unknown, unknown> | null> {
  const bus = await connect().catch((error: unknown) => {
    throw new NoPortalError('There is no session bus.', { cause: error });
  });
  try {
    const token = `kgx${randomUUID().replaceAll('-', '')}`;
    // The path is known before the call, so an answer that comes at once is heard too.
    const sender = bus.name.slice(1).replaceAll('.', '_');
    const path = `/org/freedesktop/portal/desktop/request/${sender}/${token}`;
    let end: (body: readonly unknown[]) => void = () => undefined;
    const answer = new Promise<readonly unknown[]>((resolve, reject) => {
      end = resolve;
      bus.onClose((error) => reject(error ?? new Error('The session bus has gone.')));
    });
    // Nobody waits for it when the call itself fails.
    answer.catch(() => undefined);
    await bus.subscribe({ path, interface: REQUEST, member: 'Response' }, (reply) => end(reply));
    await bus
      .call({
        destination: NAME,
        path: '/org/freedesktop/portal/desktop',
        interface: `org.freedesktop.portal.${face}`,
        member,
        signature: `${signature}a{sv}`,
        body: [...body, new Map([['handle_token', new Variant('s', token)], ...options])],
      })
      .catch((error: unknown) => {
        if (!(error instanceof DBusError)) throw error;
        throw new NoPortalError(missing, { cause: error });
      });
    const [code, results] = await answer;
    if (code === 1) return null;
    return code === 0 && results instanceof Map ? results : new Map();
  } finally {
    bus.close();
  }
}

const session = (): Promise<DBusConnection> => DBusConnection.session();

/** Asks the desktop for a place to save a file, as every desktop on Linux shows it. */
export async function promptPortalSave(
  { title, defaultName = '', defaultDirectory = '', filters = [] }: SaveFileOptions,
  connect = session,
): Promise<string | null> {
  const results = await ask(connect, {
    face: 'FileChooser',
    member: 'SaveFile',
    signature: 'ss',
    body: ['', title],
    missing: 'No portal shows dialogs for files.',
    options: [
      ['current_name', new Variant('s', defaultName)],
      ...(defaultDirectory === ''
        ? []
        : [['current_folder', new Variant('ay', bytes(defaultDirectory))] as const]),
      ...(filters.length === 0
        ? []
        : [
            [
              'filters',
              new Variant(
                'a(sa(us))',
                filters.map(({ name, extensions }) => [
                  name,
                  extensions.map((extension) => [0, patternOf(extension)]),
                ]),
              ),
            ] as const,
          ]),
    ],
  });
  if (!results) return null;
  const uris = results.get('uris');
  const list: unknown = uris instanceof Variant ? uris.value : undefined;
  const uri: unknown = Array.isArray(list) ? list[0] : undefined;
  if (typeof uri !== 'string') throw new Error('The dialog for files has failed.');
  return fileURLToPath(uri);
}

/** Lets the person choose a colour of the screen: red, green and blue in sRGB, from 0 to 1. */
export async function pickPortalColor(
  connect = session,
): Promise<readonly [number, number, number] | null> {
  const results = await ask(connect, {
    face: 'Screenshot',
    member: 'PickColor',
    signature: 's',
    body: [''],
    missing: 'No portal reads a color of the screen.',
  });
  if (!results) return null;
  const color = results.get('color');
  const parts: unknown = color instanceof Variant ? color.value : undefined;
  const [r, g, b]: readonly unknown[] = Array.isArray(parts) ? parts : [];
  if (typeof r !== 'number' || typeof g !== 'number' || typeof b !== 'number')
    throw new Error('The color could not be read.');
  return [r, g, b];
}
