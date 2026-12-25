/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { DBusConnection } from './dbus/bus.js';
import { DBusError } from './dbus/objects.js';
import { Variant } from './dbus/wire.js';
import type { SaveFileOptions } from './dialogs.js';

const NAME = 'org.freedesktop.portal.Desktop';
const REQUEST = 'org.freedesktop.portal.Request';

/** The desktop has no portal that shows dialogs for files. */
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

/** Asks the desktop for a place to save a file, as every desktop on Linux shows it. */
export async function promptPortalSave(
  { title, defaultName = '', defaultDirectory = '', filters = [] }: SaveFileOptions,
  connect: () => Promise<DBusConnection> = () => DBusConnection.session(),
): Promise<string | null> {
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
    await bus.subscribe({ path, interface: REQUEST, member: 'Response' }, (body) => end(body));
    const options = new Map<string, Variant>([
      ['handle_token', new Variant('s', token)],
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
    ]);
    await bus
      .call({
        destination: NAME,
        path: '/org/freedesktop/portal/desktop',
        interface: 'org.freedesktop.portal.FileChooser',
        member: 'SaveFile',
        signature: 'ssa{sv}',
        body: ['', title, options],
      })
      .catch((error: unknown) => {
        if (!(error instanceof DBusError)) throw error;
        throw new NoPortalError('No portal shows dialogs for files.', { cause: error });
      });
    const [code, results] = await answer;
    if (code === 1) return null;
    const uris = results instanceof Map ? results.get('uris') : undefined;
    const list: unknown = uris instanceof Variant ? uris.value : undefined;
    const uri: unknown = Array.isArray(list) ? list[0] : undefined;
    if (code !== 0 || typeof uri !== 'string') throw new Error('The dialog for files has failed.');
    return fileURLToPath(uri);
  } finally {
    bus.close();
  }
}
