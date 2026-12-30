/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { readCalendarFile } from '../ics/read.js';
import { writeCalendarFile } from '../ics/write.js';
import type { CalendarEvent } from '../library/types.js';
import type {
  CalendarAccount,
  CalendarAuthMode,
  CalendarHttpResponse,
  CalendarSyncHost,
  RemoteCalendarRef,
} from './types.js';
import {
  CALENDARS_PROPFIND,
  CTAG_PROPFIND,
  EVENTS_REPORT,
  extractNestedHref,
  firstTagText,
  HOME_SET_PROPFIND,
  parseCalendarCollections,
  parseEventResources,
  PRINCIPAL_PROPFIND,
  resolveDavUrl,
  type DavCollectionInfo,
} from './xml.js';

export interface CalDavAuth {
  readonly username?: string;
  readonly password: string | null;
  readonly authMode: CalendarAuthMode;
}

const TRUSTED_REDIRECT_SUFFIXES = [
  '.icloud.com',
  '.apple.com',
  '.fastmail.com',
  '.yandex.ru',
  '.yandex.net',
  '.mail.ru',
  '.yahoo.com',
] as const;

function canForwardAuth(fromUrl: string, toUrl: string): boolean {
  try {
    const a = new URL(fromUrl);
    const b = new URL(toUrl);
    if (a.origin === b.origin) return true;
    if (a.protocol !== 'https:' || b.protocol !== 'https:') return false;
    return TRUSTED_REDIRECT_SUFFIXES.some(
      (suffix) =>
        (a.hostname.endsWith(suffix) || a.hostname === suffix.slice(1)) &&
        b.hostname.endsWith(suffix),
    );
  } catch {
    return false;
  }
}

function encodeBasic(user: string, pass: string): string {
  const bytes = new TextEncoder().encode(`${user}:${pass}`);
  return btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''));
}

function authHeader(auth: CalDavAuth): Record<string, string> {
  if (!auth.password) return {};
  if (auth.authMode === 'bearer') return { Authorization: `Bearer ${auth.password}` };
  if (auth.authMode === 'basic' && auth.username) {
    return { Authorization: `Basic ${encodeBasic(auth.username, auth.password)}` };
  }
  return {};
}

function headerOf(headers: Readonly<Record<string, string>>, key: string): string | undefined {
  const lower = key.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === lower) return v;
  }
  return undefined;
}

async function davRequest(
  host: CalendarSyncHost,
  url: string,
  method: 'PROPFIND' | 'REPORT' | 'PUT' | 'DELETE',
  auth: CalDavAuth,
  extraHeaders: Readonly<Record<string, string>>,
  body?: string,
): Promise<CalendarHttpResponse> {
  let current = url;
  let sendAuth = true;
  for (let hop = 0; hop < 5; hop += 1) {
    const res = await host.request({
      url: current,
      method,
      headers: {
        ...(sendAuth ? authHeader(auth) : {}),
        ...extraHeaders,
      },
      ...(body !== undefined ? { body } : {}),
      timeoutMs: 25_000,
    });
    if (res.status >= 300 && res.status < 400) {
      const loc = headerOf(res.headers, 'location');
      if (!loc) return res;
      const next = resolveDavUrl(current, loc);
      sendAuth = sendAuth && canForwardAuth(current, next);
      current = next;
      continue;
    }
    return { ...res, finalUrl: res.finalUrl ?? current };
  }
  throw new Error('Too many redirects from CalDAV server.');
}

function normalizeServerUrl(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed === '') throw new Error('Enter a CalDAV server URL.');
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  const parsed = new URL(withProto);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only http:// and https:// CalDAV URLs are supported.');
  }
  return parsed.toString();
}

function explainDavStatus(status: number, url: string): Error {
  if (status === 401) {
    if (url.includes('icloud.com')) {
      return new Error(
        'iCloud sign-in failed (401). Use your Apple ID email and an App-Specific Password from appleid.apple.com.',
      );
    }
    return new Error('Authentication failed (HTTP 401). Check your username and app password.');
  }
  if (status === 403) return new Error('Permission denied by CalDAV server (HTTP 403).');
  if (status === 404)
    return new Error('CalDAV endpoint not found (HTTP 404). Verify the server URL.');
  return new Error(`CalDAV server returned HTTP ${status}.`);
}

/** Runs standard RFC 4791 CalDAV discovery (direct / .well-known -> principal -> home-set -> calendars). */
export async function discoverCalDav(
  host: CalendarSyncHost,
  rawUrl: string,
  auth: CalDavAuth,
): Promise<{ readonly resolvedUrl: string; readonly calendars: readonly DavCollectionInfo[] }> {
  const baseUrl = normalizeServerUrl(rawUrl);

  let probe = await davRequest(
    host,
    baseUrl,
    'PROPFIND',
    auth,
    { Depth: '0', 'Content-Type': 'application/xml; charset=utf-8' },
    PRINCIPAL_PROPFIND,
  );
  if (probe.status === 404 || probe.status === 405) {
    const wellKnown = new URL('/.well-known/caldav', baseUrl).toString();
    probe = await davRequest(
      host,
      wellKnown,
      'PROPFIND',
      auth,
      { Depth: '0', 'Content-Type': 'application/xml; charset=utf-8' },
      PRINCIPAL_PROPFIND,
    );
  }
  if (probe.status === 401 || probe.status === 403) throw explainDavStatus(probe.status, baseUrl);
  if (probe.status < 200 || probe.status >= 300) throw explainDavStatus(probe.status, baseUrl);

  const probeBase = probe.finalUrl ?? baseUrl;
  const principalUrl =
    extractNestedHref(probe.text, 'current-user-principal', probeBase) ?? probeBase;

  const homeRes = await davRequest(
    host,
    principalUrl,
    'PROPFIND',
    auth,
    { Depth: '0', 'Content-Type': 'application/xml; charset=utf-8' },
    HOME_SET_PROPFIND,
  );
  if (homeRes.status === 401 || homeRes.status === 403) {
    throw explainDavStatus(homeRes.status, principalUrl);
  }
  const homeBase = homeRes.finalUrl ?? principalUrl;
  const homeUrl =
    (homeRes.status >= 200 && homeRes.status < 300
      ? extractNestedHref(homeRes.text, 'calendar-home-set', homeBase)
      : null) ?? probeBase;

  const listRes = await davRequest(
    host,
    homeUrl,
    'PROPFIND',
    auth,
    { Depth: '1', 'Content-Type': 'application/xml; charset=utf-8' },
    CALENDARS_PROPFIND,
  );
  if (listRes.status < 200 || listRes.status >= 300) {
    throw explainDavStatus(listRes.status, homeUrl);
  }
  let calendars = parseCalendarCollections(listRes.text, listRes.finalUrl ?? homeUrl);

  // If the user pasted a direct single-calendar collection URL, probe Depth:0 as a fallback.
  if (calendars.length === 0) {
    const selfRes = await davRequest(
      host,
      baseUrl,
      'PROPFIND',
      auth,
      { Depth: '0', 'Content-Type': 'application/xml; charset=utf-8' },
      CALENDARS_PROPFIND,
    );
    if (selfRes.status >= 200 && selfRes.status < 300) {
      calendars = parseCalendarCollections(selfRes.text, selfRes.finalUrl ?? baseUrl);
    }
  }
  if (calendars.length === 0) {
    throw new Error('No event calendars were found on this CalDAV account.');
  }
  return { resolvedUrl: listRes.finalUrl ?? homeUrl, calendars };
}

/** Pulls all VEVENT resources from one CalDAV collection, skipping when ctag is unchanged. */
export async function pullCalDavCalendar(
  host: CalendarSyncHost,
  account: CalendarAccount,
  remote: RemoteCalendarRef,
  password: string | null,
  hasLocalEvents: boolean,
): Promise<{
  readonly notModified?: boolean;
  readonly ctag?: string;
  readonly events: readonly CalendarEvent[];
}> {
  const auth: CalDavAuth = {
    username: account.username,
    password,
    authMode: account.authMode,
  };

  let latestCtag = remote.ctag;
  if (hasLocalEvents && remote.ctag) {
    const ctagRes = await davRequest(
      host,
      remote.remoteHref,
      'PROPFIND',
      auth,
      { Depth: '0', 'Content-Type': 'application/xml; charset=utf-8' },
      CTAG_PROPFIND,
    );
    if (ctagRes.status >= 200 && ctagRes.status < 300) {
      const serverCtag = firstTagText(ctagRes.text, 'getctag') ?? undefined;
      if (serverCtag && serverCtag === remote.ctag) {
        return { notModified: true, ctag: serverCtag, events: [] };
      }
      if (serverCtag) latestCtag = serverCtag;
    }
  }

  const report = await davRequest(
    host,
    remote.remoteHref,
    'REPORT',
    auth,
    { Depth: '1', 'Content-Type': 'application/xml; charset=utf-8' },
    EVENTS_REPORT,
  );
  if (report.status < 200 || report.status >= 300) {
    throw explainDavStatus(report.status, remote.remoteHref);
  }

  const resources = parseEventResources(report.text, report.finalUrl ?? remote.remoteHref);
  const events: CalendarEvent[] = [];
  for (const res of resources) {
    const parsed = readCalendarFile(res.ics);
    for (const ev of parsed.events) {
      events.push({
        ...ev,
        id: `dav:${remote.listId}:${ev.id}`,
        calendar: remote.listId,
        remoteHref: res.href,
        ...(res.etag ? { etag: res.etag } : {}),
        ...(remote.readOnly ? { readOnly: true } : {}),
      });
    }
  }
  return { ...(latestCtag ? { ctag: latestCtag } : {}), events };
}

/** Strips the internal `dav:<listId>:` scope prefix to restore the wire RFC 5545 UID. */
export function wireUidOf(eventId: string): string {
  const m = /^dav:[^:]+:(.+)$/.exec(eventId);
  return m?.[1] ?? eventId;
}

/** Creates or updates a single event on a two-way CalDAV calendar via HTTP PUT. */
export async function pushCalDavEvent(
  host: CalendarSyncHost,
  account: CalendarAccount,
  remote: RemoteCalendarRef,
  event: CalendarEvent,
  password: string | null,
): Promise<{ readonly remoteHref: string; readonly etag?: string }> {
  const uid = wireUidOf(event.id);
  const baseHref = remote.remoteHref.endsWith('/') ? remote.remoteHref : `${remote.remoteHref}/`;
  const targetHref = event.remoteHref ?? `${baseHref}${encodeURIComponent(uid)}.ics`;
  const wireEvent: CalendarEvent = { ...event, id: uid };
  const body = writeCalendarFile([wireEvent], remote.name, event.edited || Date.now());
  const headers: Record<string, string> = {
    'Content-Type': 'text/calendar; charset=utf-8',
    ...(event.etag ? { 'If-Match': `"${event.etag}"` } : { 'If-None-Match': '*' }),
  };
  const res = await davRequest(
    host,
    targetHref,
    'PUT',
    { username: account.username, password, authMode: account.authMode },
    headers,
    body,
  );
  if (res.status < 200 || res.status >= 300) {
    throw explainDavStatus(res.status, targetHref);
  }
  const rawEtag = headerOf(res.headers, 'etag');
  const etag = rawEtag ? rawEtag.replaceAll(/^"+|"+$/g, '') : undefined;
  return { remoteHref: res.finalUrl ?? targetHref, ...(etag ? { etag } : {}) };
}

/** Deletes a single event from a two-way CalDAV calendar via HTTP DELETE. */
export async function deleteCalDavEvent(
  host: CalendarSyncHost,
  account: CalendarAccount,
  event: CalendarEvent,
  password: string | null,
): Promise<void> {
  if (!event.remoteHref) return;
  const headers: Record<string, string> = event.etag ? { 'If-Match': `"${event.etag}"` } : {};
  const res = await davRequest(
    host,
    event.remoteHref,
    'DELETE',
    { username: account.username, password, authMode: account.authMode },
    headers,
  );
  if (res.status === 404 || res.status === 410) return;
  if (res.status < 200 || res.status >= 300) {
    throw explainDavStatus(res.status, event.remoteHref);
  }
}
