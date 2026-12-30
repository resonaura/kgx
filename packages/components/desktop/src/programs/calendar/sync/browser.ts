/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type {
  CalendarHttpRequest,
  CalendarHttpResponse,
  CalendarSecretsPort,
  CalendarSyncHost,
} from './types.js';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function icsStamp(date: Date): string {
  return `${date.getUTCFullYear()}${pad2(date.getUTCMonth() + 1)}${pad2(date.getUTCDate())}T${pad2(date.getUTCHours())}${pad2(date.getUTCMinutes())}00Z`;
}

function demoIcsFor(url: string): string {
  const now = new Date();
  const base = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 16, 0));
  const tomorrow = new Date(base.getTime() + 24 * 3_600_000);
  const plusTwo = new Date(base.getTime() + 48 * 3_600_000);

  const isGoogle = url.includes('google.com');
  const isApple = url.includes('icloud.com') || url.includes('apple.com');
  const calName = isGoogle
    ? 'Google Calendar (Preview)'
    : isApple
      ? 'iCloud Calendar (Preview)'
      : 'Subscribed Calendar (Preview)';

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//YuzuOS//Browser Preview//EN',
    `X-WR-CALNAME:${calName}`,
    'BEGIN:VEVENT',
    `UID:preview-1-${encodeURIComponent(url).slice(0, 12)}@yuzu.local`,
    `DTSTART:${icsStamp(base)}`,
    `DTEND:${icsStamp(new Date(base.getTime() + 3_600_000))}`,
    `SUMMARY:${isGoogle ? 'Google Meet — Design Sync' : isApple ? 'iCloud — Family Dinner' : 'Subscribed Event'}`,
    `LOCATION:${isGoogle ? 'Google Meet' : isApple ? 'Home' : 'Online'}`,
    'DESCRIPTION:Browser CORS preview event. In native YuzuOS this URL syncs directly without CORS limits.',
    'END:VEVENT',
    'BEGIN:VEVENT',
    `UID:preview-2-${encodeURIComponent(url).slice(0, 12)}@yuzu.local`,
    `DTSTART:${icsStamp(tomorrow)}`,
    `DTEND:${icsStamp(new Date(tomorrow.getTime() + 5_400_000))}`,
    `SUMMARY:${isGoogle ? 'Product Roadmap Q1' : isApple ? 'Dentist Appointment' : 'Release Milestone'}`,
    'END:VEVENT',
    'BEGIN:VEVENT',
    `UID:preview-3-${encodeURIComponent(url).slice(0, 12)}@yuzu.local`,
    `DTSTART:${icsStamp(plusTwo)}`,
    `DTEND:${icsStamp(new Date(plusTwo.getTime() + 3_600_000))}`,
    `SUMMARY:${isGoogle ? 'Weekly Engineering All-Hands' : isApple ? 'Weekend Trip Prep' : 'Community Meetup'}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}

function demoCalDavResponse(req: CalendarHttpRequest): CalendarHttpResponse {
  const origin = new URL(req.url).origin;
  const isApple = req.url.includes('icloud.com');
  const isYandex = req.url.includes('yandex.');
  const prefix = isApple ? 'iCloud' : isYandex ? 'Yandex' : 'CalDAV';
  const depth = req.headers?.Depth ?? req.headers?.depth ?? '0';

  if (req.method === 'PUT') {
    return {
      status: 201,
      headers: { etag: `"demo-etag-${Date.now()}"` },
      text: '',
      finalUrl: req.url,
    };
  }
  if (req.method === 'DELETE') {
    return { status: 204, headers: {}, text: '', finalUrl: req.url };
  }
  if (req.method === 'REPORT') {
    const ics = demoIcsFor(req.url);
    return {
      status: 207,
      headers: { 'content-type': 'application/xml' },
      finalUrl: req.url,
      text: `<?xml version="1.0" encoding="utf-8"?>
<d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">
  <d:response>
    <d:href>${origin}/dav/personal/preview-1.ics</d:href>
    <d:propstat>
      <d:prop>
        <d:getetag>"demo-1"</d:getetag>
        <c:calendar-data><![CDATA[${ics}]]></c:calendar-data>
      </d:prop>
      <d:status>HTTP/1.1 200 OK</d:status>
    </d:propstat>
  </d:response>
</d:multistatus>`,
    };
  }
  if (req.body?.includes('current-user-principal')) {
    return {
      status: 207,
      headers: { 'content-type': 'application/xml' },
      finalUrl: req.url,
      text: `<d:multistatus xmlns:d="DAV:"><d:response><d:href>/</d:href><d:propstat><d:prop><d:current-user-principal><d:href>/dav/principal/</d:href></d:current-user-principal></d:prop></d:propstat></d:response></d:multistatus>`,
    };
  }
  if (req.body?.includes('calendar-home-set')) {
    return {
      status: 207,
      headers: { 'content-type': 'application/xml' },
      finalUrl: req.url,
      text: `<d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:response><d:href>/dav/principal/</d:href><d:propstat><d:prop><c:calendar-home-set><d:href>/dav/calendars/</d:href></c:calendar-home-set></d:prop></d:propstat></d:response></d:multistatus>`,
    };
  }
  if (depth === '1') {
    return {
      status: 207,
      headers: { 'content-type': 'application/xml' },
      finalUrl: req.url,
      text: `<d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:cs="http://calendarserver.org/ns/" xmlns:a="http://apple.com/ns/ical/">
  <d:response>
    <d:href>/dav/calendars/personal/</d:href>
    <d:propstat><d:prop>
      <d:displayname>${prefix} Personal</d:displayname>
      <d:resourcetype><d:collection/><c:calendar/></d:resourcetype>
      <a:calendar-color>#FF9F0A</a:calendar-color>
      <cs:getctag>ctag-personal-1</cs:getctag>
    </d:prop></d:propstat>
  </d:response>
  <d:response>
    <d:href>/dav/calendars/work/</d:href>
    <d:propstat><d:prop>
      <d:displayname>${prefix} Work</d:displayname>
      <d:resourcetype><d:collection/><c:calendar/></d:resourcetype>
      <a:calendar-color>#0A84FF</a:calendar-color>
      <cs:getctag>ctag-work-1</cs:getctag>
    </d:prop></d:propstat>
  </d:response>
</d:multistatus>`,
    };
  }
  return {
    status: 207,
    headers: { 'content-type': 'application/xml' },
    finalUrl: req.url,
    text: `<d:multistatus xmlns:d="DAV:" xmlns:cs="http://calendarserver.org/ns/"><d:response><d:href>${req.url}</d:href><d:propstat><d:prop><cs:getctag>ctag-personal-1</cs:getctag></d:prop></d:propstat></d:response></d:multistatus>`,
  };
}

/**
 * Browser-mode Calendar sync host.
 * Attempts real `fetch` first for CORS-enabled feeds; when browser CORS blocks third-party hosts
 * in demo mode, falls back cleanly to a realistic interactive preview so the full UI/UX can be
 * tested directly in Chrome.
 */
export function createBrowserCalendarSyncHost(options?: {
  readonly allowDemoFallback?: boolean;
}): CalendarSyncHost {
  const allowDemoFallback = options?.allowDemoFallback !== false;
  const memSecrets = new Map<string, string>();
  const secrets: CalendarSecretsPort = {
    get: async (id) => memSecrets.get(id) ?? null,
    set: async (id, secret) => {
      if (secret === null) memSecrets.delete(id);
      else memSecrets.set(id, secret);
    },
  };

  return {
    isBrowserDemo: allowDemoFallback,
    secrets,
    request: async (req) => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), req.timeoutMs ?? 15_000);
      try {
        const res = await fetch(req.url, {
          method: req.method,
          headers: req.headers,
          body: req.body,
          signal: controller.signal,
        });
        const headers: Record<string, string> = {};
        res.headers.forEach((value, key) => {
          headers[key] = value;
        });
        return {
          status: res.status,
          headers,
          text: await res.text(),
          finalUrl: res.url || req.url,
        };
      } catch (error) {
        if (!allowDemoFallback) {
          throw new Error(
            `Browser network/CORS blocked direct access to ${new URL(req.url).hostname}. Connect on native YuzuOS for direct sync.`,
          );
        }
        // In browser demo mode, return a clean interactive preview when CORS blocks external hosts.
        if (req.method === 'GET') {
          return {
            status: 200,
            headers: { 'content-type': 'text/calendar', etag: '"demo-ics-1"' },
            text: demoIcsFor(req.url),
            finalUrl: req.url,
          };
        }
        if (
          req.method === 'PROPFIND' ||
          req.method === 'REPORT' ||
          req.method === 'PUT' ||
          req.method === 'DELETE'
        ) {
          return demoCalDavResponse(req);
        }
        throw error;
      } finally {
        clearTimeout(timeout);
      }
    },
  };
}
