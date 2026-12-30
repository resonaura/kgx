/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, extname, join } from 'node:path';
import {
  CLEAN_CALENDAR,
  linkTo,
  lost,
  openKeptCalendar,
  type CalendarStore,
} from '@kgx/desktop/data';
import {
  CalendarApp,
  calendarMenus,
  CalendarSession,
  followCalendar,
  splitLinks,
  type CalendarHost,
} from '@kgx/desktop/programs';
import { createAppWidgetBridge } from '@kgx/desktop/widgets';
import { connectCalendar } from '@kgx/yuzu-data/client';
import type { Plain, YuzuHost } from '@kgx/yuzu-host';
import { defineProgram } from '@kgx/yuzu-host/program';
import { shareMenus } from '../../src/host/menus.js';
import { calendarFile, remindersFile } from '../../src/apps/folders.js';
import { createLinuxCalendarSyncHost } from '../../src/services/calendar/sync.js';
import { openLink } from '../../src/services/links.js';
import { guestsOfReminders } from '../../src/services/kept/reminders.js';
import { openStore as openJsonStore } from '../../src/services/store.js';

const report = (error: unknown): void => console.error(`Calendar: ${String(error)}`);
const reasonOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const readFiles = (paths: readonly string[]) =>
  Promise.all(
    paths
      .filter((path) => extname(path).toLowerCase() === '.ics')
      .map(async (path) => ({ name: basename(path), text: await readFile(path, 'utf8') })),
  );

/** The events in the folder of data. Where they do not open, the program says why. */
async function openStore(): Promise<CalendarStore> {
  try {
    const repository = await connectCalendar({ file: calendarFile(process.env) });
    return await openKeptCalendar(repository, () => CLEAN_CALENDAR);
  } catch (error) {
    report(error);
    return openKeptCalendar(lost(CLEAN_CALENDAR, `${reasonOf(error)} New events are not kept.`));
  }
}

const hostOf = ({ dialogs, associations, registry }: YuzuHost): CalendarHost => ({
  open: async () => readFiles((await dialogs.openPaths({ multiple: true, prompt: 'Add' })) ?? []),
  save: async (name, text) => {
    const folder = join(process.env.HOME ?? homedir(), 'Downloads');
    await mkdir(folder, { recursive: true });
    const path = await dialogs.savePath({
      title: 'Export',
      defaultName: name,
      defaultDirectory: folder,
    });
    if (path !== null) await writeFile(path, text);
  },
  openLink: (url) => openLink(url, report, { associations, registry }),
  sync: createLinuxCalendarSyncHost({
    pickLocalFolder: async () => {
      const [picked] =
        (await dialogs.openPaths({ directories: true, files: false, prompt: 'Choose' })) ?? [];
      return picked ?? null;
    },
  }),
  accountsStore: openJsonStore(join(dirname(calendarFile(process.env)), 'accounts.json'), report),
});

export default defineProgram({
  start: async ({ host, files }) => {
    const store = await openStore();
    const session = new CalendarSession(store, hostOf(host));
    void session.refreshCalendars();
    const take = (given: readonly string[]): void => {
      const { links, files: paths } = splitLinks(given);
      followCalendar(session, links);
      if (paths.length === 0) return;
      readFiles(paths).then(
        (read) => session.take(read),
        (error: unknown) => session.set({ notice: [reasonOf(error)] }),
      );
    };
    take(files);
    const reminders = guestsOfReminders({
      file: remindersFile(process.env),
      ask: (kind, name) =>
        void host.registry
          .open('com.kazumigx.yuzuos.reminders', [linkTo(kind, name)])
          .catch(report),
      report,
    });
    const leaveReminders = session.bring(reminders.guests);
    const stop = shareMenus(
      host.applicationMenu,
      () => calendarMenus(session),
      [store.subscribe, session.view.subscribe],
      report,
    );
    const widgets = createAppWidgetBridge({
      ipc: {
        send: (to, topic, data) => host.ipc.send(to, topic, data as Plain),
        on: (topic, listener) => host.ipc.on(topic, listener),
      },
      onQueryOptions: (_widgetId, queryKey) => {
        if (queryKey !== 'calendars') return [];
        const lists = session.store.state().lists.filter((l) => !l.hidden);
        return [
          { value: 'all', label: 'All Calendars' },
          ...lists.map((l) => ({ value: l.id, label: l.name })),
        ];
      },
    });
    const stopWidgetPush = store.subscribe(() => {
      void widgets.reloadTimelines('com.kazumigx.yuzuos.calendar.upcoming').catch(() => undefined);
    });
    return {
      render: (window) => <CalendarApp window={window} session={session} />,
      open: take,
      end: async () => {
        leaveReminders();
        reminders.stop();
        stopWidgetPush();
        widgets.dispose();
        stop();
        await session.end();
        await store.close?.();
      },
    };
  },
});
