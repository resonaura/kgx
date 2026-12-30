/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Color } from '../library/types.js';

export type CalendarProviderKind = 'google' | 'icloud' | 'caldav' | 'webcal' | 'local-folder';
export type CalendarSyncMode = 'ics' | 'caldav' | 'local-folder';
export type CalendarAuthMode = 'none' | 'basic' | 'bearer';
export type AccountSyncStatus = 'idle' | 'syncing' | 'ok' | 'error';

export type CalDavPresetId =
  'icloud' | 'nextcloud' | 'fastmail' | 'yandex' | 'mailru' | 'yahoo' | 'radicale' | 'custom';

export interface CalDavPreset {
  readonly id: CalDavPresetId;
  readonly label: string;
  readonly url: string;
  readonly placeholderUrl: string;
  readonly authHint: string;
}

export const CALDAV_PRESETS: readonly CalDavPreset[] = [
  {
    id: 'icloud',
    label: 'Apple iCloud',
    url: 'https://caldav.icloud.com/',
    placeholderUrl: 'https://caldav.icloud.com/',
    authHint: 'Use your Apple ID email and an App-Specific Password from appleid.apple.com.',
  },
  {
    id: 'nextcloud',
    label: 'Nextcloud / ownCloud',
    url: '',
    placeholderUrl: 'https://cloud.example.com/remote.php/dav',
    authHint: 'Use your username and an App Password from Nextcloud Security settings.',
  },
  {
    id: 'fastmail',
    label: 'Fastmail',
    url: 'https://caldav.fastmail.com/dav/',
    placeholderUrl: 'https://caldav.fastmail.com/dav/',
    authHint: 'Use your Fastmail email and a CalDAV App Password.',
  },
  {
    id: 'yandex',
    label: 'Yandex',
    url: 'https://caldav.yandex.ru/',
    placeholderUrl: 'https://caldav.yandex.ru/',
    authHint: 'Use your Yandex email and an App Password from Yandex ID security settings.',
  },
  {
    id: 'mailru',
    label: 'Mail.ru',
    url: 'https://calendar.mail.ru/',
    placeholderUrl: 'https://calendar.mail.ru/',
    authHint: 'Use your Mail.ru email and an App Password for external apps.',
  },
  {
    id: 'yahoo',
    label: 'Yahoo',
    url: 'https://caldav.calendar.yahoo.com/',
    placeholderUrl: 'https://caldav.calendar.yahoo.com/',
    authHint: 'Use your Yahoo email and an App Password from Yahoo Account Security.',
  },
  {
    id: 'radicale',
    label: 'Radicale / Baïkal',
    url: '',
    placeholderUrl: 'https://dav.example.com/radicale/',
    authHint: 'Enter your server URL and account credentials.',
  },
  {
    id: 'custom',
    label: 'Custom CalDAV',
    url: '',
    placeholderUrl: 'https://dav.example.com/.well-known/caldav',
    authHint: 'Any RFC 4791 CalDAV server (Synology, SOGo, DavMail, Proton Bridge, etc.).',
  },
];

export interface RemoteCalendarRef {
  /** Local `CalendarList.id` backing this remote calendar. */
  readonly listId: string;
  /** Full remote collection URL (CalDAV) or feed URL (ICS) or folder path. */
  readonly remoteHref: string;
  readonly name: string;
  readonly color: Color;
  readonly ctag?: string;
  readonly etag?: string;
  readonly readOnly: boolean;
}

export interface CalendarAccount {
  readonly id: string;
  readonly provider: CalendarProviderKind;
  readonly mode: CalendarSyncMode;
  readonly label: string;
  readonly url: string;
  readonly username?: string;
  readonly authMode: CalendarAuthMode;
  /** Auto-refresh interval in minutes (0 = manual only). */
  readonly refreshMinutes: number;
  readonly enabled: boolean;
  readonly calendars: readonly RemoteCalendarRef[];
  readonly lastSyncAt?: number;
  readonly lastError?: string;
  readonly syncState?: AccountSyncStatus;
}

export interface NewAccountDraft {
  readonly provider: CalendarProviderKind;
  readonly mode: CalendarSyncMode;
  readonly label?: string;
  readonly url: string;
  readonly username?: string;
  readonly password?: string;
  readonly authMode?: CalendarAuthMode;
  readonly color?: Color;
  readonly refreshMinutes?: number;
}

export interface CalendarHttpRequest {
  readonly url: string;
  readonly method: 'GET' | 'PROPFIND' | 'REPORT' | 'PUT' | 'DELETE' | 'OPTIONS';
  readonly headers?: Readonly<Record<string, string>>;
  readonly body?: string;
  readonly timeoutMs?: number;
}

export interface CalendarHttpResponse {
  readonly status: number;
  readonly headers: Readonly<Record<string, string>>;
  readonly text: string;
  readonly finalUrl?: string;
}

export interface CalendarSecretsPort {
  readonly get: (accountId: string) => Promise<string | null>;
  readonly set: (accountId: string, secret: string | null) => Promise<void>;
}

export interface LocalFolderFile {
  readonly name: string;
  readonly text: string;
}

export interface CalendarSyncHost {
  /** Executes HTTP/WebDAV requests (native Node fetch on Linux; browser fetch/demo in web). */
  readonly request: (req: CalendarHttpRequest) => Promise<CalendarHttpResponse>;
  /** Stores account passwords/app-passwords in the OS keyring (or session memory in browser). */
  readonly secrets: CalendarSecretsPort;
  /** Optional native Linux reader for local `.ics` directories (vdirsyncer / Evolution / local). */
  readonly readLocalFolder?: (folderPath: string) => Promise<readonly LocalFolderFile[]>;
  /** Optional native folder picker for Local `.ics` Folder sync. */
  readonly pickLocalFolder?: () => Promise<string | null>;
  /** True when running in browser demo mode (enables optional CORS-free demo previews). */
  readonly isBrowserDemo?: boolean;
}

export interface CalendarSyncState {
  readonly accounts: readonly CalendarAccount[];
  readonly syncing: boolean;
  readonly lastError: string | null;
}

export const REFRESH_INTERVALS = [
  { value: '5', label: 'Every 5 minutes' },
  { value: '15', label: 'Every 15 minutes' },
  { value: '30', label: 'Every 30 minutes' },
  { value: '60', label: 'Every hour' },
  { value: '1440', label: 'Every day' },
  { value: '0', label: 'Manually' },
] as const;
