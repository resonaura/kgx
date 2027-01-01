/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorePort } from '../../../core/ports.js';
import { createValue, type Value } from '../../../core/value.js';
import { newId } from '../../notes/text/types.js';
import { readCalendarFile } from '../ics/read.js';
import * as change from '../library/change.js';
import type { CalendarStore } from '../library/store.js';
import { COLORS, type CalendarEvent, type CalendarLibrary, type Color } from '../library/types.js';
import {
  deleteCalDavEvent,
  discoverCalDav,
  pullCalDavCalendar,
  pushCalDavEvent,
} from './caldav.js';
import { fetchIcsFeed, normalizeFeedUrl } from './ics-feed.js';
import type {
  CalendarAccount,
  CalendarProviderKind,
  CalendarSyncHost,
  CalendarSyncState,
  NewAccountDraft,
  RemoteCalendarRef,
} from './types.js';

const DEFAULT_REFRESH_MINUTES = 15;

function parseSavedAccounts(raw: string | null): readonly CalendarAccount[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    const list = Array.isArray(parsed)
      ? parsed
      : typeof parsed === 'object' &&
          parsed !== null &&
          Array.isArray((parsed as { accounts?: unknown }).accounts)
        ? (parsed as { accounts: unknown[] }).accounts
        : [];
    const out: CalendarAccount[] = [];
    for (const item of list) {
      if (typeof item !== 'object' || item === null) continue;
      const r = item as Record<string, unknown>;
      if (typeof r.id !== 'string' || typeof r.url !== 'string' || typeof r.provider !== 'string') {
        continue;
      }
      const mode = r.mode === 'caldav' || r.mode === 'local-folder' ? r.mode : 'ics';
      const authMode = r.authMode === 'basic' || r.authMode === 'bearer' ? r.authMode : 'none';
      const calendars = Array.isArray(r.calendars)
        ? r.calendars.flatMap((c): RemoteCalendarRef[] => {
            if (typeof c !== 'object' || c === null) return [];
            const cr = c as Record<string, unknown>;
            if (typeof cr.listId !== 'string' || typeof cr.remoteHref !== 'string') return [];
            const color = COLORS.find((one) => one === cr.color) ?? 'hueBlue';
            return [
              {
                listId: cr.listId,
                remoteHref: cr.remoteHref,
                name: typeof cr.name === 'string' ? cr.name : 'Calendar',
                color,
                ...(typeof cr.ctag === 'string' ? { ctag: cr.ctag } : {}),
                ...(typeof cr.etag === 'string' ? { etag: cr.etag } : {}),
                readOnly: cr.readOnly === true,
              },
            ];
          })
        : [];
      out.push({
        id: r.id,
        provider: r.provider as CalendarProviderKind,
        mode,
        label:
          typeof r.label === 'string'
            ? r.label
            : defaultProviderLabel(r.provider as CalendarProviderKind),
        url: r.url,
        ...(typeof r.username === 'string' ? { username: r.username } : {}),
        authMode,
        refreshMinutes:
          typeof r.refreshMinutes === 'number' && Number.isFinite(r.refreshMinutes)
            ? Math.max(0, r.refreshMinutes)
            : DEFAULT_REFRESH_MINUTES,
        enabled: r.enabled !== false,
        calendars,
        ...(typeof r.lastSyncAt === 'number' ? { lastSyncAt: r.lastSyncAt } : {}),
        syncState: 'idle',
      });
    }
    return out;
  } catch {
    return [];
  }
}

export function defaultProviderLabel(provider: CalendarProviderKind): string {
  switch (provider) {
    case 'google':
      return 'Google Calendar';
    case 'icloud':
      return 'Apple iCloud';
    case 'caldav':
      return 'CalDAV';
    case 'webcal':
      return 'Subscription';
    case 'local-folder':
      return 'Local Folder';
  }
}

function defaultColorFor(provider: CalendarProviderKind, index: number): Color {
  if (provider === 'google') return 'hueBlue';
  if (provider === 'icloud') return 'hueOrange';
  if (provider === 'webcal') return 'hueViolet';
  if (provider === 'local-folder') return 'hueTeal';
  return COLORS[index % COLORS.length] ?? 'hueGreen';
}

function errMsg(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Coordinates external calendar accounts (Google Secret iCal / no-API-key, Apple iCloud CalDAV
 * & webcal, third-party CalDAV servers, subscribed `.ics` URLs, and Linux local `.ics` folders).
 */
export class CalendarSyncManager {
  readonly state: Value<CalendarSyncState>;
  private readonly store: CalendarStore;
  readonly host: CalendarSyncHost;
  private readonly accountsStore?: StorePort;
  private timer: ReturnType<typeof setInterval> | null = null;
  private readonly inflight = new Set<string>();
  private disposed = false;

  constructor(options: {
    readonly store: CalendarStore;
    readonly host: CalendarSyncHost;
    readonly accountsStore?: StorePort;
  }) {
    this.store = options.store;
    this.host = options.host;
    this.accountsStore = options.accountsStore;
    const saved = parseSavedAccounts(options.accountsStore?.load() ?? null);
    this.state = createValue<CalendarSyncState>({
      accounts: saved,
      syncing: false,
      lastError: null,
    });
    this.ensureListsExist(saved);
    this.startTicker();
  }

  private persist(): void {
    if (!this.accountsStore) return;
    // Passwords are NEVER serialized here; they live exclusively in `host.secrets`.
    const clean = this.state
      .state()
      .accounts.map(({ syncState: _s, lastError: _e, ...rest }) => rest);
    this.accountsStore.save(JSON.stringify({ version: 1, accounts: clean }));
  }

  private ensureListsExist(accounts: readonly CalendarAccount[]): void {
    const refs = accounts.flatMap((a) => a.calendars);
    if (refs.length === 0) return;
    this.store.set((lib) => {
      const known = new Set(lib.lists.map((l) => l.id));
      const missing = refs
        .filter((r) => !known.has(r.listId))
        .map((r) => ({ id: r.listId, name: r.name, color: r.color, hidden: false }));
      return missing.length === 0 ? lib : { ...lib, lists: [...lib.lists, ...missing] };
    });
  }

  private startTicker(): void {
    if (this.timer !== null) return;
    this.timer = setInterval(() => {
      if (this.disposed) return;
      const now = Date.now();
      for (const acc of this.state.state().accounts) {
        if (!acc.enabled || acc.refreshMinutes <= 0) continue;
        const due = (acc.lastSyncAt ?? 0) + acc.refreshMinutes * 60_000;
        if (now >= due) void this.syncAccount(acc.id);
      }
    }, 60_000);
  }

  /** Looks up which external account & remote calendar own a given `CalendarList.id`. */
  listMeta(
    listId: string,
  ): { readonly account: CalendarAccount; readonly remote: RemoteCalendarRef } | null {
    for (const account of this.state.state().accounts) {
      const remote = account.calendars.find((c) => c.listId === listId);
      if (remote) return { account, remote };
    }
    return null;
  }

  isReadOnlyList(listId: string): boolean {
    const meta = this.listMeta(listId);
    return meta ? meta.remote.readOnly : false;
  }

  /** Returns the primary writable external calendar (preferring Apple iCloud CalDAV) when connected. */
  defaultWritableListId(): string | null {
    const accounts = this.state.state().accounts.filter((a) => a.enabled && a.mode === 'caldav');
    const icloud = accounts.find((a) => a.provider === 'icloud');
    const ordered = icloud ? [icloud, ...accounts.filter((a) => a !== icloud)] : accounts;
    for (const acc of ordered) {
      const cal = acc.calendars.find((c) => !c.readOnly);
      if (cal) return cal.listId;
    }
    return null;
  }

  /** Connects a new Google, Apple iCloud, CalDAV, webcal/.ics, or local-folder calendar account. */
  async connectAccount(draft: NewAccountDraft): Promise<CalendarAccount> {
    const id = `acc-${newId()}`;
    const refreshMinutes = draft.refreshMinutes ?? DEFAULT_REFRESH_MINUTES;
    const authMode =
      draft.authMode ?? (draft.mode === 'caldav' ? 'basic' : draft.password ? 'basic' : 'none');
    const password = draft.password?.trim() ? draft.password : null;

    if (draft.mode === 'local-folder') {
      if (!this.host.readLocalFolder) {
        throw new Error('Local folder sync is only available in native YuzuOS.');
      }
      const folder = draft.url.trim();
      if (!folder) throw new Error('Choose a local folder containing .ics files.');
      const listId = `ext-${newId()}`;
      const name =
        draft.label?.trim() || folder.split('/').filter(Boolean).at(-1) || 'Local Folder';
      const color =
        draft.color ?? defaultColorFor('local-folder', this.state.state().accounts.length);
      const account: CalendarAccount = {
        id,
        provider: 'local-folder',
        mode: 'local-folder',
        label: name,
        url: folder,
        authMode: 'none',
        refreshMinutes,
        enabled: true,
        calendars: [{ listId, remoteHref: folder, name, color, readOnly: true }],
        syncState: 'idle',
      };
      this.registerAccount(account);
      await this.syncAccount(account.id);
      return this.accountById(account.id) ?? account;
    }

    if (draft.mode === 'caldav') {
      const discovered = await discoverCalDav(this.host, draft.url, {
        username: draft.username?.trim(),
        password,
        authMode,
      });
      if (password) await this.host.secrets.set(id, password);
      const calendars: RemoteCalendarRef[] = discovered.calendars.map((c) => ({
        listId: `ext-${newId()}`,
        remoteHref: c.href,
        name: c.name,
        color: c.color,
        ...(c.ctag ? { ctag: c.ctag } : {}),
        readOnly: c.readOnly,
      }));
      const label =
        draft.label?.trim() || draft.username?.trim() || defaultProviderLabel(draft.provider);
      const account: CalendarAccount = {
        id,
        provider: draft.provider,
        mode: 'caldav',
        label,
        url: discovered.resolvedUrl,
        ...(draft.username?.trim() ? { username: draft.username.trim() } : {}),
        authMode,
        refreshMinutes,
        enabled: true,
        calendars,
        syncState: 'idle',
      };
      this.registerAccount(account);
      await this.syncAccount(account.id);
      return this.accountById(account.id) ?? account;
    }

    // ICS / Google Secret iCal / Apple webcal / generic subscription
    const normalizedUrl = normalizeFeedUrl(draft.url, draft.provider);
    if (password) await this.host.secrets.set(id, password);
    const listId = `ext-${newId()}`;
    const fallbackName = draft.label?.trim() || defaultProviderLabel(draft.provider);
    const color =
      draft.color ?? defaultColorFor(draft.provider, this.state.state().accounts.length);
    const account: CalendarAccount = {
      id,
      provider: draft.provider,
      mode: 'ics',
      label: fallbackName,
      url: normalizedUrl,
      ...(draft.username?.trim() ? { username: draft.username.trim() } : {}),
      authMode,
      refreshMinutes,
      enabled: true,
      calendars: [{ listId, remoteHref: normalizedUrl, name: fallbackName, color, readOnly: true }],
      syncState: 'idle',
    };

    // Validate & pull BEFORE persisting so broken URLs report immediately without polluting sidebar.
    const pulled = await fetchIcsFeed(this.host, account, listId, undefined, password);
    const resolvedName = draft.label?.trim() || pulled.name || fallbackName;
    const finalized: CalendarAccount = {
      ...account,
      label: resolvedName,
      lastSyncAt: Date.now(),
      syncState: 'ok',
      calendars: [
        {
          listId,
          remoteHref: normalizedUrl,
          name: resolvedName,
          color,
          ...(pulled.etag ? { etag: pulled.etag } : {}),
          readOnly: true,
        },
      ],
    };
    this.registerAccount(finalized);
    this.replaceCalendarEvents(listId, pulled.events);
    return finalized;
  }

  private registerAccount(account: CalendarAccount): void {
    this.state.set((s) => ({ ...s, accounts: [...s.accounts, account], lastError: null }));
    this.ensureListsExist([account]);
    this.persist();
  }

  private accountById(id: string): CalendarAccount | undefined {
    return this.state.state().accounts.find((a) => a.id === id);
  }

  private patchAccount(id: string, patch: Partial<CalendarAccount>): void {
    this.state.set((s) => {
      const accounts = s.accounts.map((a) => (a.id === id ? { ...a, ...patch } : a));
      return {
        accounts,
        syncing: accounts.some((a) => a.syncState === 'syncing'),
        lastError: patch.lastError ?? s.lastError,
      };
    });
  }

  private replaceCalendarEvents(listId: string, nextEvents: readonly CalendarEvent[]): void {
    this.store.set((lib: CalendarLibrary) => ({
      ...lib,
      events: [...lib.events.filter((e) => e.calendar !== listId), ...nextEvents],
    }));
  }

  async syncAccount(accountId: string): Promise<void> {
    if (this.inflight.has(accountId)) return;
    const account = this.accountById(accountId);
    if (!account || !account.enabled) return;

    this.inflight.add(accountId);
    this.patchAccount(accountId, { syncState: 'syncing', lastError: undefined });
    try {
      const password = await this.host.secrets.get(accountId);
      const updatedCalendars: RemoteCalendarRef[] = [];

      if (account.mode === 'local-folder') {
        if (!this.host.readLocalFolder) throw new Error('Local folder sync unavailable.');
        const files = await this.host.readLocalFolder(account.url);
        const [ref] = account.calendars;
        if (ref) {
          const allEvents: CalendarEvent[] = [];
          for (const file of files) {
            const parsed = readCalendarFile(file.text);
            for (const ev of parsed.events) {
              allEvents.push({
                ...ev,
                id: `sub:${ref.listId}:${ev.id}`,
                calendar: ref.listId,
                readOnly: true,
              });
            }
          }
          this.replaceCalendarEvents(ref.listId, allEvents);
          updatedCalendars.push(ref);
        }
      } else if (account.mode === 'ics') {
        const [ref] = account.calendars;
        if (ref) {
          const pulled = await fetchIcsFeed(this.host, account, ref.listId, ref.etag, password);
          if (!pulled.notModified) {
            this.replaceCalendarEvents(ref.listId, pulled.events);
          }
          updatedCalendars.push({
            ...ref,
            ...(pulled.etag ? { etag: pulled.etag } : {}),
          });
        }
      } else {
        const existingEvents = this.store.state().events;
        for (const ref of account.calendars) {
          const hasLocal = existingEvents.some((e) => e.calendar === ref.listId);
          const pulled = await pullCalDavCalendar(this.host, account, ref, password, hasLocal);
          if (!pulled.notModified) {
            this.replaceCalendarEvents(ref.listId, pulled.events);
          }
          updatedCalendars.push({
            ...ref,
            ...(pulled.ctag ? { ctag: pulled.ctag } : {}),
          });
        }
      }

      this.patchAccount(accountId, {
        calendars: updatedCalendars.length > 0 ? updatedCalendars : account.calendars,
        lastSyncAt: Date.now(),
        syncState: 'ok',
        lastError: undefined,
      });
      this.persist();
    } catch (error) {
      this.patchAccount(accountId, { syncState: 'error', lastError: errMsg(error) });
    } finally {
      this.inflight.delete(accountId);
    }
  }

  async syncAll(): Promise<void> {
    const enabled = this.state.state().accounts.filter((a) => a.enabled);
    await Promise.all(enabled.map((a) => this.syncAccount(a.id)));
  }

  /** Pushes a local create/update/delete on a two-way CalDAV calendar back to the remote server. */
  async pushLocalChange(
    kind: 'upsert' | 'delete',
    event: CalendarEvent,
  ): Promise<{ readonly error?: string }> {
    const meta = this.listMeta(event.calendar);
    if (!meta || meta.account.mode !== 'caldav' || meta.remote.readOnly) return {};
    try {
      const password = await this.host.secrets.get(meta.account.id);
      if (kind === 'delete') {
        await deleteCalDavEvent(this.host, meta.account, event, password);
        return {};
      }
      const saved = await pushCalDavEvent(this.host, meta.account, meta.remote, event, password);
      this.store.set((lib) => ({
        ...lib,
        events: lib.events.map((e) =>
          e.id === event.id
            ? { ...e, remoteHref: saved.remoteHref, ...(saved.etag ? { etag: saved.etag } : {}) }
            : e,
        ),
      }));
      return {};
    } catch (error) {
      const message = errMsg(error);
      this.patchAccount(meta.account.id, { syncState: 'error', lastError: message });
      return { error: message };
    }
  }

  updateAccount(
    accountId: string,
    patch: Partial<Pick<CalendarAccount, 'label' | 'refreshMinutes' | 'enabled'>>,
  ): void {
    this.patchAccount(accountId, patch);
    this.persist();
  }

  async removeAccount(accountId: string): Promise<void> {
    const account = this.accountById(accountId);
    if (!account) return;
    await this.host.secrets.set(accountId, null).catch(() => undefined);
    const listIds = new Set(account.calendars.map((c) => c.listId));
    this.state.set((s) => ({
      ...s,
      accounts: s.accounts.filter((a) => a.id !== accountId),
    }));
    this.store.set((lib) => {
      let next = lib;
      for (const id of listIds) next = change.removeList(next, id);
      return next;
    });
    this.persist();
  }

  dispose(): void {
    this.disposed = true;
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}
