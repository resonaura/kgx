/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { COLORS, type Color } from '../library/types.js';

export const PRINCIPAL_PROPFIND = `<?xml version="1.0" encoding="utf-8"?>
<d:propfind xmlns:d="DAV:">
  <d:prop>
    <d:current-user-principal/>
  </d:prop>
</d:propfind>`;

export const HOME_SET_PROPFIND = `<?xml version="1.0" encoding="utf-8"?>
<d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">
  <d:prop>
    <c:calendar-home-set/>
  </d:prop>
</d:propfind>`;

export const CALENDARS_PROPFIND = `<?xml version="1.0" encoding="utf-8"?>
<d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:cs="http://calendarserver.org/ns/" xmlns:a="http://apple.com/ns/ical/">
  <d:prop>
    <d:displayname/>
    <d:resourcetype/>
    <cs:getctag/>
    <d:sync-token/>
    <a:calendar-color/>
    <c:supported-calendar-component-set/>
    <d:current-user-privilege-set/>
  </d:prop>
</d:propfind>`;

export const CTAG_PROPFIND = `<?xml version="1.0" encoding="utf-8"?>
<d:propfind xmlns:d="DAV:" xmlns:cs="http://calendarserver.org/ns/">
  <d:prop>
    <cs:getctag/>
    <d:displayname/>
  </d:prop>
</d:propfind>`;

export const EVENTS_REPORT = `<?xml version="1.0" encoding="utf-8"?>
<c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">
  <d:prop>
    <d:getetag/>
    <c:calendar-data/>
  </d:prop>
  <c:filter>
    <c:comp-filter name="VCALENDAR">
      <c:comp-filter name="VEVENT"/>
    </c:comp-filter>
  </c:filter>
</c:calendar-query>`;

export interface DavCollectionInfo {
  readonly href: string;
  readonly name: string;
  readonly color: Color;
  readonly ctag?: string;
  readonly isCalendar: boolean;
  readonly supportsEvents: boolean;
  readonly readOnly: boolean;
}

export interface DavEventResource {
  readonly href: string;
  readonly etag?: string;
  readonly ics: string;
}

/** Strips potentially unsafe DOCTYPE/ENTITY declarations before XML scanning. */
function sanitizeXml(raw: string): string {
  return raw.replaceAll(/<!DOCTYPE[\s\S]*?>/gi, '').replaceAll(/<!ENTITY[\s\S]*?>/gi, '');
}

/** Decodes standard XML character entities safely (no external entity expansion). */
export function decodeXmlText(raw: string): string {
  const withoutCdata = raw.replaceAll(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  return withoutCdata
    .replaceAll(/&#x([0-9a-fA-F]+);/g, (_m, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replaceAll(/&#(\d+);/g, (_m, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replaceAll('&amp;', '&');
}

/** Extracts all blocks matching a namespace-agnostic XML local tag name. */
export function matchTagBlocks(xml: string, localName: string): readonly string[] {
  const clean = sanitizeXml(xml);
  const re = new RegExp(
    `<(?:[a-zA-Z0-9_-]+:)?${localName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:[a-zA-Z0-9_-]+:)?${localName}>`,
    'gi',
  );
  const out: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = re.exec(clean)) !== null) {
    if (match[1] !== undefined) out.push(match[1]);
  }
  return out;
}

/** Extracts the first inner text of a namespace-agnostic XML tag. */
export function firstTagText(xml: string, localName: string): string | null {
  const [first] = matchTagBlocks(xml, localName);
  return first === undefined ? null : decodeXmlText(first).trim();
}

/** Checks whether a namespace-agnostic XML tag appears (self-closing or paired). */
export function hasTag(xml: string, localName: string): boolean {
  const re = new RegExp(`<(?:[a-zA-Z0-9_-]+:)?${localName}(?:\\s[^>]*)?\\/?>`, 'i');
  return re.test(xml);
}

/** Resolves a DAV href (relative, root-relative, or absolute) against a base URL. */
export function resolveDavUrl(baseUrl: string, href: string): string {
  const trimmed = href.trim();
  if (trimmed === '') return baseUrl;
  try {
    return new URL(trimmed, baseUrl).toString();
  } catch {
    return trimmed;
  }
}

/** Extracts the first `<href>` inside a target wrapper property (e.g. `calendar-home-set`). */
export function extractNestedHref(
  xml: string,
  propLocalName: string,
  baseUrl: string,
): string | null {
  for (const block of matchTagBlocks(xml, propLocalName)) {
    const href = firstTagText(block, 'href');
    if (href) return resolveDavUrl(baseUrl, href);
  }
  return null;
}

const HUE_RGB: readonly (readonly [Color, number, number, number])[] = [
  ['hueBlue', 10, 132, 255],
  ['hueGreen', 48, 209, 88],
  ['hueOrange', 255, 159, 10],
  ['hueRed', 255, 69, 58],
  ['hueViolet', 191, 90, 242],
  ['hueYellow', 255, 214, 10],
  ['hueTeal', 100, 210, 255],
  ['hueRose', 255, 55, 95],
];

/** Maps an iCloud/CalDAV `#RRGGBB` or `#RRGGBBAA` color into the nearest semantic theme hue. */
export function mapServerHexToHue(raw: string | null, fallbackIndex = 0): Color {
  if (!raw) return COLORS[fallbackIndex % COLORS.length] ?? 'hueBlue';
  const m = /^#?([0-9a-fA-F]{6})/.exec(raw.trim());
  if (!m?.[1]) return COLORS[fallbackIndex % COLORS.length] ?? 'hueBlue';
  const r = Number.parseInt(m[1].slice(0, 2), 16);
  const g = Number.parseInt(m[1].slice(2, 4), 16);
  const b = Number.parseInt(m[1].slice(4, 6), 16);
  let best: Color = 'hueBlue';
  let bestDist = Infinity;
  for (const [hue, hr, hg, hb] of HUE_RGB) {
    const d = (r - hr) ** 2 + (g - hg) ** 2 + (b - hb) ** 2;
    if (d < bestDist) {
      bestDist = d;
      best = hue;
    }
  }
  return best;
}

/** Parses a `PROPFIND Depth:1` multistatus XML listing into calendar collections. */
export function parseCalendarCollections(
  xml: string,
  baseUrl: string,
): readonly DavCollectionInfo[] {
  const responses = matchTagBlocks(xml, 'response');
  const out: DavCollectionInfo[] = [];
  for (const [index, block] of responses.entries()) {
    const rawHref = firstTagText(block, 'href');
    if (!rawHref) continue;
    const href = resolveDavUrl(baseUrl, rawHref);
    const resourceType = matchTagBlocks(block, 'resourcetype').join(' ');
    const isCalendar = hasTag(resourceType, 'calendar');
    if (!isCalendar) continue;

    // Filter out VTODO-only / VJOURNAL-only collections (e.g. Apple Reminders lists on iCloud).
    const compSet = matchTagBlocks(block, 'supported-calendar-component-set').join(' ');
    const supportsEvents = compSet === '' || /name\s*=\s*["']VEVENT["']/i.test(compSet);
    if (!supportsEvents) continue;

    const privs = matchTagBlocks(block, 'current-user-privilege-set').join(' ');
    const readOnly =
      privs !== '' &&
      !hasTag(privs, 'write') &&
      !hasTag(privs, 'write-content') &&
      !hasTag(privs, 'all');

    const name = firstTagText(block, 'displayname') || nameFromHref(href);
    const color = mapServerHexToHue(firstTagText(block, 'calendar-color'), index);
    const ctag = firstTagText(block, 'getctag') ?? firstTagText(block, 'sync-token') ?? undefined;
    out.push({
      href,
      name,
      color,
      ...(ctag ? { ctag } : {}),
      isCalendar,
      supportsEvents,
      readOnly,
    });
  }
  return out;
}

function nameFromHref(href: string): string {
  const parts = href.replace(/\/+$/, '').split('/');
  const tail = parts.at(-1) ?? 'Calendar';
  try {
    return decodeURIComponent(tail) || 'Calendar';
  } catch {
    return tail || 'Calendar';
  }
}

/** Parses a `REPORT calendar-query` multistatus XML response into raw `.ics` resources. */
export function parseEventResources(xml: string, baseUrl: string): readonly DavEventResource[] {
  const responses = matchTagBlocks(xml, 'response');
  const out: DavEventResource[] = [];
  for (const block of responses) {
    const rawHref = firstTagText(block, 'href');
    const ics = firstTagText(block, 'calendar-data');
    if (!rawHref || !ics || !ics.includes('BEGIN:VCALENDAR')) continue;
    const rawEtag = firstTagText(block, 'getetag');
    const etag = rawEtag ? rawEtag.replaceAll(/^"+|"+$/g, '') : undefined;
    out.push({
      href: resolveDavUrl(baseUrl, rawHref),
      ...(etag ? { etag } : {}),
      ics,
    });
  }
  return out;
}
