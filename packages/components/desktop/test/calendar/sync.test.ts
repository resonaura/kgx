/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it, vi } from 'vitest';
import type { StorePort } from '../../src/core/ports.js';
import {
  CalendarSession,
  CLEAN_CALENDAR,
  normalizeFeedUrl,
  openCalendar,
  type CalendarHttpRequest,
  type CalendarHttpResponse,
  type CalendarSyncHost,
} from '../../src/programs/calendar/index.js';
import { openClock } from '../../src/programs/clock/index.js';
import { LocatorSession, YuzuFinddProvider } from '../../src/programs/locator/index.js';
import { openWeather } from '../../src/programs/weather/index.js';
import { createCalendarWidgetProvider } from '../../src/widgets/builtin/calendar.js';
import { buildNotesData } from '../../src/widgets/builtin/notes-data.js';

function memoryStore(): StorePort & { text: string | null } {
  const box = { text: null as string | null };
  return {
    get text() {
      return box.text;
    },
    set text(v) {
      box.text = v;
    },
    load: () => box.text,
    save: (v) => {
      box.text = v;
    },
  };
}

const GOOGLE_ICS = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'PRODID:-//Google Inc//Google Calendar 70.9054//EN',
  'X-WR-CALNAME:My Google Schedule',
  'X-WR-TIMEZONE:America/Vancouver',
  'BEGIN:VEVENT',
  'UID:google-evt-1@google.com',
  'DTSTART:20261230T180000Z',
  'DTEND:20261230T190000Z',
  'SUMMARY:Google Sync Call',
  'LOCATION:Google Meet',
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

const ICLOUD_EVENT_ICS = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'BEGIN:VEVENT',
  'UID:icloud-uid-42',
  'DTSTART:20261231T170000Z',
  'DTEND:20261231T183000Z',
  'SUMMARY:iCloud Flight Check-In',
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

describe('Calendar external sync URL normalization', () => {
  it('normalizes Google secret iCal, embed URLs, bare Google IDs, and Apple webcal links', () => {
    expect(
      normalizeFeedUrl(
        'https://calendar.google.com/calendar/ical/user%40gmail.com/private-secret/basic.ics',
        'google',
      ),
    ).toBe('https://calendar.google.com/calendar/ical/user%40gmail.com/private-secret/basic.ics');

    expect(
      normalizeFeedUrl(
        'https://calendar.google.com/calendar/embed?src=team%40group.calendar.google.com&ctz=UTC',
        'google',
      ),
    ).toBe(
      'https://calendar.google.com/calendar/ical/team%40group.calendar.google.com/public/basic.ics',
    );

    expect(normalizeFeedUrl('dev@example.com', 'google')).toBe(
      'https://calendar.google.com/calendar/ical/dev%40example.com/public/basic.ics',
    );

    expect(normalizeFeedUrl('webcal://p42-caldav.icloud.com/published/2/token123', 'icloud')).toBe(
      'https://p42-caldav.icloud.com/published/2/token123',
    );

    expect(() => normalizeFeedUrl('file:///etc/passwd', 'webcal')).toThrow();
    expect(() => normalizeFeedUrl('javascript:alert(1)', 'webcal')).toThrow();
  });
});

describe('Google Calendar (no API key), Apple iCloud CalDAV, and Local Folder sync', () => {
  it('syncs Google Secret iCal without API key, respects 304 ETag, and blocks local edits on read-only events', async () => {
    let calls = 0;
    const secrets = new Map<string, string>();
    const accountsStore = memoryStore();
    const host: CalendarSyncHost = {
      secrets: {
        get: async (id) => secrets.get(id) ?? null,
        set: async (id, val) => {
          if (val === null) secrets.delete(id);
          else secrets.set(id, val);
        },
      },
      request: async (req) => {
        calls += 1;
        if (req.headers?.['If-None-Match'] === '"g-etag-1"') {
          return { status: 304, headers: { etag: '"g-etag-1"' }, text: '' };
        }
        return { status: 200, headers: { etag: '"g-etag-1"' }, text: GOOGLE_ICS };
      },
    };

    const session = new CalendarSession(
      openCalendar(memoryStore(), () => CLEAN_CALENDAR),
      {
        open: async () => [],
        save: async () => undefined,
        openLink: () => undefined,
        sync: host,
        accountsStore,
      },
    );

    const acc = await session.sync.connectAccount({
      provider: 'google',
      mode: 'ics',
      url: 'https://calendar.google.com/calendar/ical/test/private-xyz/basic.ics',
    });

    expect(acc.label).toBe('My Google Schedule');
    expect(acc.calendars).toHaveLength(1);
    const listId = acc.calendars[0]?.listId ?? '';
    expect(session.sync.isReadOnlyList(listId)).toBe(true);

    const syncedEvents = session.store.state().events.filter((e) => e.calendar === listId);
    expect(syncedEvents).toHaveLength(1);
    expect(syncedEvents[0]?.title).toBe('Google Sync Call');
    expect(syncedEvents[0]?.readOnly).toBe(true);

    // Local deletion is blocked for subscribed read-only events
    session.remove({ event: syncedEvents[0]!, at: syncedEvents[0]!.start }, 'all');
    expect(session.store.state().events.filter((e) => e.calendar === listId)).toHaveLength(1);

    // Subsequent sync sends If-None-Match and receives 304 without dropping events
    await session.sync.syncAccount(acc.id);
    expect(calls).toBe(2);
    expect(session.store.state().events.filter((e) => e.calendar === listId)).toHaveLength(1);

    await session.end();
  });

  it('discovers Apple iCloud CalDAV across shard redirects, pushes PUT/DELETE, and keeps passwords out of JSON', async () => {
    const requests: CalendarHttpRequest[] = [];
    const secrets = new Map<string, string>();
    const accountsStore = memoryStore();

    const host: CalendarSyncHost = {
      secrets: {
        get: async (id) => secrets.get(id) ?? null,
        set: async (id, val) => {
          if (val === null) secrets.delete(id);
          else secrets.set(id, val);
        },
      },
      request: async (req): Promise<CalendarHttpResponse> => {
        requests.push(req);
        // Simulate iCloud shard redirect from caldav.icloud.com -> p42-caldav.icloud.com
        if (req.url === 'https://caldav.icloud.com/' && req.method === 'PROPFIND') {
          return {
            status: 302,
            headers: { location: 'https://p42-caldav.icloud.com/' },
            text: '',
          };
        }
        if (req.method === 'PROPFIND' && req.body?.includes('current-user-principal')) {
          return {
            status: 207,
            headers: {},
            finalUrl: req.url,
            text: `<d:multistatus xmlns:d="DAV:"><d:response><d:href>/</d:href><d:propstat><d:prop><d:current-user-principal><d:href>/12345/principal/</d:href></d:current-user-principal></d:prop></d:propstat></d:response></d:multistatus>`,
          };
        }
        if (req.method === 'PROPFIND' && req.body?.includes('calendar-home-set')) {
          return {
            status: 207,
            headers: {},
            finalUrl: req.url,
            text: `<d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:response><d:href>/12345/principal/</d:href><d:propstat><d:prop><c:calendar-home-set><d:href>/12345/calendars/</d:href></c:calendar-home-set></d:prop></d:propstat></d:response></d:multistatus>`,
          };
        }
        if (req.method === 'PROPFIND' && req.headers?.Depth === '1') {
          return {
            status: 207,
            headers: {},
            finalUrl: req.url,
            text: `<d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:cs="http://calendarserver.org/ns/" xmlns:a="http://apple.com/ns/ical/">
              <d:response><d:href>/12345/calendars/home/</d:href><d:propstat><d:prop>
                <d:displayname>iCloud Personal</d:displayname>
                <d:resourcetype><d:collection/><c:calendar/></d:resourcetype>
                <a:calendar-color>#FF9F0A</a:calendar-color>
                <cs:getctag>ctag-1</cs:getctag>
                <c:supported-calendar-component-set><c:comp name="VEVENT"/></c:supported-calendar-component-set>
              </d:prop></d:propstat></d:response>
              <d:response><d:href>/12345/calendars/tasks/</d:href><d:propstat><d:prop>
                <d:displayname>Reminders Only</d:displayname>
                <d:resourcetype><d:collection/><c:calendar/></d:resourcetype>
                <c:supported-calendar-component-set><c:comp name="VTODO"/></c:supported-calendar-component-set>
              </d:prop></d:propstat></d:response>
            </d:multistatus>`,
          };
        }
        if (req.method === 'REPORT') {
          return {
            status: 207,
            headers: {},
            finalUrl: req.url,
            text: `<d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">
              <d:response>
                <d:href>/12345/calendars/home/icloud-uid-42.ics</d:href>
                <d:propstat><d:prop><d:getetag>"etag-42"</d:getetag><c:calendar-data><![CDATA[${ICLOUD_EVENT_ICS}]]></c:calendar-data></d:prop></d:propstat>
              </d:response>
            </d:multistatus>`,
          };
        }
        if (req.method === 'PUT') {
          return { status: 201, headers: { etag: '"etag-new"' }, text: '', finalUrl: req.url };
        }
        if (req.method === 'DELETE') {
          return { status: 204, headers: {}, text: '' };
        }
        return { status: 404, headers: {}, text: '' };
      },
    };

    const session = new CalendarSession(
      openCalendar(memoryStore(), () => CLEAN_CALENDAR),
      {
        open: async () => [],
        save: async () => undefined,
        openLink: () => undefined,
        sync: host,
        accountsStore,
      },
    );

    const acc = await session.sync.connectAccount({
      provider: 'icloud',
      mode: 'caldav',
      url: 'https://caldav.icloud.com/',
      username: 'user@icloud.com',
      password: 'abcd-efgh-ijkl-mnop',
      authMode: 'basic',
    });

    // VTODO-only Reminders collection must be filtered out; color mapped to hueOrange
    expect(acc.calendars).toHaveLength(1);
    expect(acc.calendars[0]?.name).toBe('iCloud Personal');
    expect(acc.calendars[0]?.color).toBe('hueOrange');
    expect(acc.calendars[0]?.readOnly).toBe(false);

    // Password stored ONLY in keyring secret port, NEVER in accountsStore JSON
    expect(secrets.get(acc.id)).toBe('abcd-efgh-ijkl-mnop');
    expect(accountsStore.text).not.toContain('abcd-efgh-ijkl-mnop');

    // Shard redirect preserved Authorization on trusted *.icloud.com host
    const shardReq = requests.find((r) => r.url === 'https://p42-caldav.icloud.com/');
    expect(shardReq?.headers?.Authorization).toMatch(/^Basic /);

    // Pulled event exists with remoteHref + etag
    const listId = acc.calendars[0]!.listId;
    const pulled = session.store.state().events.find((e) => e.calendar === listId);
    expect(pulled?.title).toBe('iCloud Flight Check-In');
    expect(pulled?.etag).toBe('etag-42');

    // Creating a new event on the iCloud calendar triggers CalDAV PUT
    session.write(
      {
        title: 'Dinner in Tokyo',
        place: 'Shibuya',
        text: '',
        url: '',
        start: '2026-12-31T19:00:00',
        end: '2026-12-31T20:00:00',
        allDay: false,
        status: 'confirmed',
        alarms: [],
        calendar: listId,
        zone: 'UTC',
      },
      null,
    );
    await vi.waitFor(() => {
      expect(requests.some((r) => r.method === 'PUT')).toBe(true);
    });
    const putReq = requests.find((r) => r.method === 'PUT');
    expect(putReq?.body).toContain('SUMMARY:Dinner in Tokyo');

    // Deleting the synced event triggers CalDAV DELETE with If-Match
    session.remove({ event: pulled!, at: pulled!.start }, 'all');
    await vi.waitFor(() => {
      expect(requests.some((r) => r.method === 'DELETE')).toBe(true);
    });
    const delReq = requests.find((r) => r.method === 'DELETE');
    expect(delReq?.headers?.['If-Match']).toBe('"etag-42"');

    // Removing account clears keyring secret and removes calendar list
    await session.sync.removeAccount(acc.id);
    expect(secrets.has(acc.id)).toBe(false);
    expect(session.store.state().lists.some((l) => l.id === listId)).toBe(false);
    await session.end();
  });

  it('syncs a local .ics folder cleanly (vdirsyncer / Linux host)', async () => {
    const host: CalendarSyncHost = {
      secrets: { get: async () => null, set: async () => undefined },
      request: async () => ({ status: 404, headers: {}, text: '' }),
      readLocalFolder: async () => [{ name: 'work.ics', text: GOOGLE_ICS }],
    };
    const session = new CalendarSession(
      openCalendar(memoryStore(), () => CLEAN_CALENDAR),
      {
        open: async () => [],
        save: async () => undefined,
        openLink: () => undefined,
        sync: host,
      },
    );
    const acc = await session.sync.connectAccount({
      provider: 'local-folder',
      mode: 'local-folder',
      url: '/home/user/.calendars',
    });
    expect(session.store.state().events.some((e) => e.title === 'Google Sync Call')).toBe(true);
    await session.sync.removeAccount(acc.id);
    await session.end();
  });
});

describe('Real OS mode starts clean without sample/demo data', () => {
  it('keeps Calendar, Clock, Weather, Locator, and Widgets clean when demo seeding is disabled', () => {
    expect(CLEAN_CALENDAR.events).toHaveLength(0);
    expect(CLEAN_CALENDAR.lists).toHaveLength(1);

    const clock = openClock(memoryStore(), { seedDefaults: false });
    expect(clock.state.state().alarms).toHaveLength(0);
    expect(clock.state.state().recentTimers).toHaveLength(0);
    expect(clock.state.state().cities).toHaveLength(1);
    clock.dispose();

    const weather = openWeather(memoryStore(), undefined, { seedDemoLocations: false });
    expect(weather.state.state().locations).toHaveLength(1);
    weather.dispose();

    const locator = new LocatorSession({ providers: [new YuzuFinddProvider()] });
    expect(locator.state().me.streetAddress).toBe('');
    expect(locator.state().devices).toHaveLength(0);
    locator.dispose();

    const calWidget = createCalendarWidgetProvider(undefined, { demo: false });
    const calData = calWidget.placeholder('medium', { calendarId: 'all', showAllDay: true });
    expect(calData.events).toHaveLength(0);

    const notesData = buildNotesData(undefined, { folder: 'all', showCompleted: true }, false);
    expect(notesData.tasks).toHaveLength(0);
    expect(notesData.notes).toHaveLength(0);
    expect(notesData.totalNotes).toBe(0);
  });
});
