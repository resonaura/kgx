/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { say } from '../../locale/messages.js';
import { calendarReminders } from '../../programs/reminders/library/agenda.js';
import { watchReminders, watchSpots } from '../../programs/reminders/library/ring.js';
import {
  firstReminders,
  followReminders,
  openReminders,
  RemindersApp,
  remindersMenus,
  RemindersSession,
} from '../../programs/reminders/index.js';
import { smallPicture } from '../../programs/media/thumb.js';
import { createOpenMeteoClient } from '../../programs/weather/api.js';
import type { Guest, GuestHome } from '../guests.js';
import { createPageHost } from '../page.js';
import type { MockSystem } from '../system.js';
import { useProgramWindow, type Props } from '../window.js';

const Reminders = React.memo(function Reminders({
  session,
  ...props
}: Props & { readonly session: RemindersSession }) {
  return <RemindersApp window={useProgramWindow(props)} session={session} />;
});

const geolocation = (): Geolocation | undefined =>
  typeof navigator === 'undefined' ? undefined : navigator.geolocation;

function sessionOf({ keep, dialogs, io }: GuestHome): RemindersSession {
  const places = createOpenMeteoClient();
  const position = geolocation();
  return new RemindersSession(openReminders(keep('reminders'), firstReminders), {
    openLink: createPageHost().openLink,
    pickImage: async () => {
      const [path] =
        (await dialogs.openPaths({
          prompt: 'Open',
          filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'heic'] }],
          hostAccept: 'image/*',
        })) ?? [];
      return path === undefined ? null : smallPicture(await io.read(path), path);
    },
    findPlaces: async (query, signal) =>
      (await places.searchLocations(query, signal)).map(
        ({ name, region, latitude, longitude }) => ({
          name: [name, region].filter(Boolean).join(', '),
          latitude,
          longitude,
        }),
      ),
    ...(position
      ? {
          here: () =>
            new Promise((found, failed) => {
              position.getCurrentPosition(
                ({ coords: { latitude, longitude } }) => found({ latitude, longitude }),
                failed,
                { timeout: 12_000 },
              );
            }),
        }
      : {}),
  });
}

/** Tells of reminders with a place. The browser is asked for the place only when there are some. */
function watchPlaces(session: RemindersSession, see: ReturnType<typeof watchSpots>): () => void {
  const position = geolocation();
  if (!position) return () => undefined;
  let watch: number | null = null;
  const look = (): void => {
    const wanted = session.library.reminders.some(({ spot, done }) => spot && done === null);
    if (wanted && watch === null)
      watch = position.watchPosition(
        ({ coords }) => see(coords),
        () => undefined,
      );
    else if (!wanted && watch !== null) {
      position.clearWatch(watch);
      watch = null;
    }
  };
  look();
  const stop = session.store.subscribe(look);
  return () => {
    stop();
    if (watch !== null) position.clearWatch(watch);
  };
}

export function remindersGuest(home: GuestHome): Guest & { readonly session: RemindersSession } {
  const session = sessionOf(home);
  const { calendar, locale } = home;
  /** The reminders that the notes on the screen are of. */
  const told = new Map<string, string>();

  const start = (system: MockSystem): (() => void) => {
    const ring = ({ name, title, body }: { name: string; title: string; body: string }): void => {
      const { preferredLanguages } = locale();
      const note = system.notify({
        appId: 'reminders',
        title,
        body,
        actions: [
          { id: 'complete', label: say(preferredLanguages, 'Complete') },
          { id: 'later', label: say(preferredLanguages, 'Remind Me in 1 Hour') },
        ],
      });
      told.set(note, name);
    };
    const library = () => session.library;
    const stops = [
      watchReminders({ library, ring, system: locale }),
      watchPlaces(session, watchSpots({ library, ring, system: locale })),
      calendar.bring(calendarReminders(session, () => system.ports.apps.launch('reminders'))),
    ];
    return () => {
      for (const stop of stops) stop();
    };
  };

  return {
    session,
    id: 'reminders',
    draw: (props) => <Reminders {...props} session={session} />,
    menus: () => remindersMenus(session),
    open: (links) => followReminders(session, links),
    start,
    act: ({ id }, action) => {
      const reminder = told.get(id);
      if (reminder === undefined) return;
      told.delete(id);
      if (action === 'complete') session.finish(reminder);
      else if (action === 'later') session.snooze(reminder, 60);
    },
    end: () => void session.end(),
  };
}
