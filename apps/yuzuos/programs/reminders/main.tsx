/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { readFile } from 'node:fs/promises';
import { EMPTY_REMINDERS, lost, openKeptReminders, type RemindersStore } from '@kgx/desktop/data';
import {
  createOpenMeteoClient,
  followReminders,
  RemindersApp,
  remindersMenus,
  RemindersSession,
  smallPicture,
  splitLinks,
  type RemindersHost,
} from '@kgx/desktop/programs';
import { connectReminders } from '@kgx/yuzu-data/client';
import type { YuzuHost } from '@kgx/yuzu-host';
import { defineProgram } from '@kgx/yuzu-host/program';
import { remindersFile } from '../../src/apps/folders.js';
import { shareMenus } from '../../src/host/menus.js';
import { settingsFrom } from '../../src/host/settings.js';
import { openApple } from '../../src/services/apple/account.js';
import { openLink } from '../../src/services/links.js';

const report = (error: unknown): void => console.error(`Reminders: ${String(error)}`);
const reasonOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** The reminders in the folder of data. Where they do not open, the program says why. */
async function openStore(): Promise<RemindersStore> {
  try {
    const repository = await connectReminders({ file: remindersFile(process.env) });
    return await openKeptReminders(repository);
  } catch (error) {
    report(error);
    return openKeptReminders(
      lost(EMPTY_REMINDERS, `${reasonOf(error)} New reminders are not kept.`),
    );
  }
}

function hostOf({ dialogs, associations, registry }: YuzuHost): RemindersHost {
  const places = createOpenMeteoClient();
  return {
    openLink: (url) => openLink(url, report, { associations, registry }),
    pickImage: async () => {
      const [path] = (await dialogs.openPaths({ prompt: 'Open' })) ?? [];
      return path === undefined ? null : smallPicture(await readFile(path), path);
    },
    findPlaces: async (query, signal) =>
      (await places.searchLocations(query, signal)).map(
        ({ name, region, latitude, longitude }) => ({
          name: [name, region].filter(Boolean).join(', '),
          latitude,
          longitude,
        }),
      ),
  };
}

export default defineProgram({
  start: async ({ host, desktop, files }) => {
    const store = await openStore();
    const settings = settingsFrom(desktop, report);
    const { account: apple, stop: leaveApple } = openApple(process.env, report, {
      id: 'reminders',
      wishes: settings,
    });
    const session = new RemindersSession(store, { ...hostOf(host), apple });
    const take = (given: readonly string[]): void =>
      followReminders(session, splitLinks(given).links);
    take(files);
    const stop = shareMenus(
      host.applicationMenu,
      () => remindersMenus(session),
      [store.subscribe, session.view.subscribe],
      report,
    );
    return {
      render: (window) => <RemindersApp window={window} session={session} />,
      open: take,
      end: async () => {
        stop();
        await session.end();
        leaveApple();
        await store.close?.();
      },
    };
  },
});
