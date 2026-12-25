/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { ConformanceCheck } from '@kgx/app/testing';
import { YUZU_SERVICE_NAMES, type IpcMessage } from '../port/services.js';
import { checkWith, fail, refuses, same, type YuzuConformanceOptions } from './check.js';
import { fileChecks } from './files.js';

export type { YuzuConformanceOptions } from './check.js';

const unique = (): string => `conformance-${Date.now().toString(36)}`;

/**
 * What every adapter of `YuzuHost` has to do, for any test runner:
 * `for (const { name, run } of yuzuHostConformance({ create })) it(name, run)`. The services of
 * `AppHost` have a suite of their own in `@kgx/app/testing`.
 */
export function yuzuHostConformance(options: YuzuConformanceOptions): readonly ConformanceCheck[] {
  const check = checkWith(options);
  return [
    check('says of every service whether it is there, and why not', async (host) => {
      for (const name of YUZU_SERVICE_NAMES) {
        const { support } = host[name];
        if (!support.supported && !support.reason.trim())
          fail(`${name} is not there without a why`);
      }
      await Promise.resolve();
    }),
    ...fileChecks(options),
    check('lets nobody change the system', async ({ fs }) => {
      const { home } = fs.places;
      await refuses('protected', () => fs.remove(home));
      await refuses('protected', () => fs.trash('/'));
      await refuses('protected', () => fs.write('/file', 'x'));
    }),
    check('keeps settings, and says when they change', async ({ settings }) => {
      const key = unique();
      const heard: unknown[] = [];
      const stop = settings.onChange((name, value) => heard.push([name, value]));
      same('nothing', (await settings.get(key)) === undefined, true);
      await settings.set(key, { size: [1, 2], name: 'ю' });
      same('the setting', await settings.get(key), { size: [1, 2], name: 'ю' });
      await settings.set(key, undefined);
      same('the forgotten', (await settings.get(key)) === undefined, true);
      stop();
      await settings.set(key, 1);
      await settings.set(key, undefined);
      same('what was heard', heard, [
        [key, { size: [1, 2], name: 'ю' }],
        [key, null],
      ]);
    }),
    check('takes a badge and a progress, and no progress past its end', async ({ dock }) => {
      await dock.setBadge('3');
      await dock.setProgress(0.5);
      await dock.setBadge(null);
      await dock.setProgress(null);
      const wrong = await dock.setProgress(1.5).then(
        () => true,
        () => false,
      );
      if (wrong) fail('a progress of 1.5 was taken');
    }),
    check('brings a message to the program that listens', async (host) => {
      const topic = unique();
      same('without a listener', await host.ipc.send(host.appId, topic, 1), false);
      const stops: (() => void)[] = [];
      const heard = new Promise<IpcMessage>((resolve) => {
        stops.push(host.ipc.on(topic, resolve));
      });
      same('with one', await host.ipc.send(host.appId, topic, { a: [1] }), true);
      same('the message', await heard, { from: host.appId, topic, data: { a: [1] } });
      for (const stop of stops) stop();
      same('after it', await host.ipc.send(host.appId, topic, 1), false);
    }),
    check('knows the programs, and starts none that is not there', async ({ registry }) => {
      const apps = await registry.list();
      same('every id once', new Set(apps.map(({ id }) => id)).size, apps.length);
      const started = await registry.open(unique()).then(
        () => true,
        () => false,
      );
      if (started) fail('a program that is not there was started');
    }),
    check('opens a kind of file with the program that was chosen', async (host) => {
      const { associations, fs } = host;
      const kind = await associations.typeOf(`${fs.places.documents}/Note.TXT`);
      same('the kind', kind, 'text/plain');
      same('no kind', await associations.typeOf('/a.b/none'), 'application/octet-stream');
      const able = await associations.appsFor(kind);
      const last = able.at(-1);
      if (!last || able.length < 2) return;
      await associations.choose(kind, last.id);
      same('the first', (await associations.appsFor(kind))[0]?.id, last.id);
      await associations.choose(kind, undefined);
      same('as before', (await associations.appsFor(kind))[0]?.id, able[0]?.id);
    }),
  ];
}
