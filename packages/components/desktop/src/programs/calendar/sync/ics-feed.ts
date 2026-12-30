/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { readCalendarFile } from '../ics/read.js';
import type { CalendarEvent } from '../library/types.js';
import type { CalendarAccount, CalendarProviderKind, CalendarSyncHost } from './types.js';

/**
 * Normalizes Google Calendar, Apple webcal, and generic `.ics` subscription inputs into safe HTTPS URLs.
 * Supports:
 * - `webcal://...` and `webcals://...` -> `https://...`
 * - Google Calendar Secret/Public iCal URL (`https://calendar.google.com/calendar/ical/.../basic.ics`)
 * - Google Calendar embed URL (`https://calendar.google.com/calendar/embed?src=<id>`) -> public `.ics`
 * - Bare Google Calendar ID / email (`someone@gmail.com` or `...group.calendar.google.com`) when provider === 'google'
 */
export function normalizeFeedUrl(raw: string, provider: CalendarProviderKind): string {
  const trimmed = raw.trim();
  if (trimmed === '') throw new Error('Enter a calendar URL.');

  if (
    provider === 'google' &&
    !trimmed.includes('://') &&
    /^[^\s/]+@[^\s/]+\.[^\s/]+$/.test(trimmed)
  ) {
    return `https://calendar.google.com/calendar/ical/${encodeURIComponent(trimmed)}/public/basic.ics`;
  }

  let candidate = trimmed;
  if (/^webcals?:\/\//i.test(candidate)) {
    candidate = candidate.replace(/^webcals?:\/\//i, 'https://');
  } else if (/^[a-z][a-z0-9+.-]*:/i.test(candidate) && !/^https?:/i.test(candidate)) {
    throw new Error('Only http://, https://, and webcal:// calendar addresses are supported.');
  } else if (!/^https?:\/\//i.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error('The calendar URL is not valid.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only http://, https://, and webcal:// calendar addresses are supported.');
  }

  // Convert Google Calendar embed links automatically into their public iCal feed URL.
  if (parsed.hostname === 'calendar.google.com' && parsed.pathname.startsWith('/calendar/embed')) {
    const src = parsed.searchParams.get('src');
    if (src) {
      return `https://calendar.google.com/calendar/ical/${encodeURIComponent(src)}/public/basic.ics`;
    }
  }
  return parsed.toString();
}

export interface FeedSyncResult {
  readonly notModified?: boolean;
  readonly name?: string;
  readonly etag?: string;
  readonly events: readonly CalendarEvent[];
}

function buildAuthHeader(
  account: Pick<CalendarAccount, 'authMode' | 'username'>,
  password: string | null,
): Record<string, string> {
  if (!password) return {};
  if (account.authMode === 'bearer') {
    return { Authorization: `Bearer ${password}` };
  }
  if (account.authMode === 'basic' && account.username) {
    const bytes = new TextEncoder().encode(`${account.username}:${password}`);
    const encoded = btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''));
    return { Authorization: `Basic ${encoded}` };
  }
  return {};
}

/** Fetches and parses a Google Secret iCal, Apple webcal://, or third-party `.ics` feed. */
export async function fetchIcsFeed(
  host: CalendarSyncHost,
  account: CalendarAccount,
  listId: string,
  previousEtag: string | undefined,
  password: string | null,
): Promise<FeedSyncResult> {
  const url = normalizeFeedUrl(account.url, account.provider);
  const headers: Record<string, string> = {
    Accept: 'text/calendar, text/plain;q=0.9, */*;q=0.5',
    ...buildAuthHeader(account, password),
    ...(previousEtag ? { 'If-None-Match': previousEtag } : {}),
  };

  const res = await host.request({ url, method: 'GET', headers, timeoutMs: 20_000 });
  if (res.status === 304) return { notModified: true, etag: previousEtag, events: [] };
  if (res.status === 401 || res.status === 403) {
    throw new Error(
      account.provider === 'google'
        ? 'Google Calendar denied access. Check that you copied the full Secret address in iCal format (ending in basic.ics).'
        : 'Access denied (HTTP ' + String(res.status) + '). Check the calendar URL or credentials.',
    );
  }
  if (res.status === 404) {
    throw new Error('Calendar feed not found (HTTP 404). Verify the URL.');
  }
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`Calendar server returned HTTP ${res.status}.`);
  }
  if (!res.text.includes('BEGIN:VCALENDAR')) {
    throw new Error(
      account.provider === 'google'
        ? 'The Google link returned HTML instead of an .ics feed. Copy the "Secret address in iCal format" from Google Calendar Settings.'
        : 'The server did not return a valid iCalendar (.ics) document.',
    );
  }

  const parsed = readCalendarFile(res.text);
  const etag = res.headers['etag'] ?? res.headers['ETag'] ?? previousEtag;
  const fallbackZone = parsed.timeZone ?? null;
  const events: CalendarEvent[] = parsed.events.map((event) => ({
    ...event,
    id: `sub:${listId}:${event.id}`,
    calendar: listId,
    zone: event.allDay ? null : (event.zone ?? fallbackZone),
    readOnly: true,
  }));

  return {
    ...(parsed.name ? { name: parsed.name } : {}),
    ...(etag ? { etag } : {}),
    events,
  };
}
