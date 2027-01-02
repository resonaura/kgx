/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { dirname, join } from 'node:path';
import { speaksWithApple, type SettingsPort } from '@kgx/desktop';
import { openKeptReminders, openKeptVoice } from '@kgx/desktop/data';
import {
  AppleDevices,
  applePhotos,
  compactCached,
  NotesSyncBridge,
  RemindersICloudBridge,
  ReverseGeocoder,
  VoiceICloudBridge,
  warmICloudThumbnails,
  type LocatorEntity,
  type NativeAppleAuthStatus,
  type PhotoRecord,
} from '@kgx/desktop/programs';
import { connectReminders, connectVoice } from '@kgx/yuzu-data/client';
import type { Env } from '@kgx/yuzu-registry/node';
import {
  cacheFolder,
  notesFile,
  remindersFile,
  stateFile,
  systemFolder,
  voiceFile,
} from '../../apps/folders.js';
import { appIdOf } from '../../programs/names.js';
import { openNotesOf } from '../../programs/notes.js';
import { openLinuxPhotoCache } from '../photos/cache.js';
import { openStore } from '../store.js';
import { decodeBytesHere, m4aHere, soundsIn } from '../voice/files.js';
import { commandOf } from '../voice/run.js';
import { openApple } from './account.js';
import { appleAuthdBinaryPath, createAppleAuthdClient } from './daemon.js';
import { unchangedPhotos } from './photos.js';

export interface AppleBackgroundSyncOptions {
  readonly env: Env;
  readonly settings: Pick<SettingsPort, 'state' | 'subscribe'>;
  readonly isAppRunning: (appId: string) => boolean;
  readonly report: (message: string) => void;
}

const TICK_MS = 30_000;
const INITIAL_DELAY_MS = 6_000;
const INTERVALS = {
  notes: 90_000,
  reminders: 90_000,
  locator: 180_000,
  photos: 300_000,
  voice: 300_000,
} as const;

type SyncService = keyof typeof INTERVALS;

const unref = (timer: ReturnType<typeof setTimeout> | ReturnType<typeof setInterval>): void => {
  if (typeof timer.unref === 'function') timer.unref();
};

/**
 * OS-level background iCloud synchronizer hosted by the YuzuOS shell.
 * Keeps Notes, Reminders, Locator (+ reverse-geocoded addresses), Photos (index + warm thumbnails),
 * and Voice Memos synchronized even while their standalone app processes are closed.
 * Skips any service whose app is currently running so SQLite/cache writers never contend.
 */
export function startAppleBackgroundSync(options: AppleBackgroundSyncOptions): () => void {
  const { env, settings, isAppRunning, report } = options;
  const apple = openApple(env, (err) => report(String(err)), { id: 'backgroundSync', wishes: settings });
  const authdBin =
    systemFolder(env, 'dist/apple/yuzu-apple-authd') ?? appleAuthdBinaryPath(process.cwd());
  const authdRpc = createAppleAuthdClient({
    binaryPath: authdBin,
    env: env as NodeJS.ProcessEnv,
    report,
  });
  const autoLinkedAddresses = new Set<string>();
  const locatorClient = new AppleDevices(apple.account);
  const lastRun: Record<SyncService, number> = {
    notes: 0,
    reminders: 0,
    locator: 0,
    photos: 0,
    voice: 0,
  };
  let stopped = false;
  let busy = false;
  let initialTimer: ReturnType<typeof setTimeout> | undefined;

  const canSync = (): boolean =>
    !stopped &&
    speaksWithApple(settings.state().wishes.apple, 'backgroundSync') &&
    apple.account.state.state().step === 'in';

  const syncNotes = async (): Promise<boolean> => {
    if (isAppRunning(appIdOf('notes')) || !speaksWithApple(settings.state().wishes.apple, 'notes'))
      return false;
    if (!apple.account.has('ckdatabasews')) return false;
    const dbFile = notesFile(env);
    const store = await openNotesOf(dirname(dirname(dbFile)), report);
    const bridge = new NotesSyncBridge(
      store,
      undefined,
      null,
      Date.now,
      undefined,
      apple.account,
      openStore(join(dirname(dbFile), 'sync.json'), report),
    );
    try {
      await bridge.syncICloud();
      await bridge.flushPendingPushes();
    } finally {
      await store.close?.();
    }
    return true;
  };

  const syncReminders = async (): Promise<boolean> => {
    if (
      isAppRunning(appIdOf('reminders')) ||
      !speaksWithApple(settings.state().wishes.apple, 'reminders')
    ) {
      return false;
    }
    if (!apple.account.has('ckdatabasews')) return false;
    const store = await openKeptReminders(await connectReminders({ file: remindersFile(env) }));
    const bridge = new RemindersICloudBridge(store, apple.account);
    try {
      await bridge.pull();
    } finally {
      bridge.stop();
      await store.close?.();
    }
    return true;
  };

  const syncLocator = async (): Promise<boolean> => {
    if (
      isAppRunning(appIdOf('locator')) ||
      !speaksWithApple(settings.state().wishes.apple, 'findMy')
    ) {
      return false;
    }
    if (!apple.account.has('findme')) return false;
    const store = openStore(join(dirname(stateFile(env)), 'locator.json'), report);
    let existing: Record<string, unknown> = {};
    const raw = store.load();
    if (raw) {
      try {
        const parsed: unknown = JSON.parse(raw);
        if (typeof parsed === 'object' && parsed !== null) {
          existing = parsed as Record<string, unknown>;
        }
      } catch {
        // Ignore unreadable state; fresh merge below.
      }
    }
    const geoSeed =
      typeof existing.geoCache === 'object' && existing.geoCache !== null
        ? (existing.geoCache as Readonly<Record<string, string>>)
        : undefined;
    const geocoder = new ReverseGeocoder(geoSeed);
    const snap = await locatorClient.snapshot();
    if (snap.health.failed) return true;
    const incoming: LocatorEntity[] = [...snap.people, ...snap.devices, ...snap.items];
    const lang = settings.state().wishes.timeLocale.preferredLanguages[0] ?? 'en';
    let budget = 12;
    for (let i = 0; i < incoming.length; i += 1) {
      const entity = incoming[i]!;
      if (!entity.coord || entity.place) continue;
      let place = geocoder.peek(entity.coord);
      if (!place && budget > 0) {
        budget -= 1;
        place = (await geocoder.resolve(entity.coord, lang)) ?? undefined;
      }
      if (place) incoming[i] = { ...entity, place };
    }
    const prevCached = Array.isArray(existing.cached)
      ? (existing.cached as readonly LocatorEntity[])
      : [];
    const nonApple = prevCached.filter((one) => one.provider !== 'apple-bridge');
    const merged = compactCached([...incoming, ...nonApple], new Set());
    store.save(
      JSON.stringify({
        ...existing,
        cached: merged,
        geoCache: geocoder.exportCache(),
      }),
    );
    return true;
  };

  const ensureNativeAuthLinked = async (): Promise<void> => {
    if (!canSync() || !authdRpc.available()) return;
    const creds = apple.account.savedLogin();
    if (!creds || autoLinkedAddresses.has(creds.address)) return;
    autoLinkedAddresses.add(creds.address);
    try {
      const status = await authdRpc.call<NativeAppleAuthStatus>('auth.status');
      if (status.state !== 'signed_out') return;
      await authdRpc.call<NativeAppleAuthStatus>('auth.login', {
        apple_id: creds.address,
        password: creds.password,
      });
    } catch (error) {
      report(`Background native Apple auth link: ${String(error)}`);
    }
  };

  const syncPhotos = async (): Promise<boolean> => {
    if (
      isAppRunning(appIdOf('photos')) ||
      !speaksWithApple(settings.state().wishes.apple, 'photos')
    ) {
      return false;
    }
    if (!apple.account.has('ckdatabasews')) return false;
    const cache = openLinuxPhotoCache({ root: join(cacheFolder(env), 'photos') });
    const owner = apple.account.state.state().address;
    const active = (): boolean =>
      canSync() && owner === apple.account.state.state().address &&
      !isAppRunning(appIdOf('photos')) && speaksWithApple(settings.state().wishes.apple, 'photos');
    // Keep compositor memory bounded: NEVER parse or full-scan a 40k+ photo (60+ MB) archive
    // inside `yuzuos-shell`. Only inspect the tiny recent head snapshot (~400 KB) or fetch at
    // most 2 newest pages (~200 photos) to keep recent thumbnails warm; Photos.app performs full
    // archive scans in its own isolated process.
    const recent = await unchangedPhotos(apple.account, cache);
    if (!active()) return false;
    let rows: readonly PhotoRecord[] = recent ?? (await cache.readIndex('icloud', 'recent'));
    if (!active()) return false;
    if (!recent && rows.length === 0) {
      const newest: PhotoRecord[] = [];
      let pages = 0;
      for await (const page of applePhotos(apple.account)) {
        if (!active()) return false;
        newest.push(...page);
        pages += 1;
        if (pages >= 2 || newest.length >= 120) break;
      }
      rows = newest;
    }
    if (active() && rows.length > 0)
      await warmICloudThumbnails(apple.account, cache, rows, { limit: 24 });
    return true;
  };

  const syncVoice = async (): Promise<boolean> => {
    if (isAppRunning(appIdOf('voice')) || !speaksWithApple(settings.state().wishes.apple, 'drive'))
      return false;
    if (!apple.account.has('drivews') || !apple.account.has('docws')) return false;
    const file = voiceFile(env);
    const ffmpeg = await commandOf('ffmpeg', env);
    const store = await openKeptVoice(await connectVoice({ file }));
    const bridge = new VoiceICloudBridge(
      store,
      {
        files: soundsIn(join(dirname(file), 'sounds')),
        ...(ffmpeg
          ? {
              m4a: (sound, title) => m4aHere(ffmpeg, sound, title),
              decodeAudio: (bytes, name) => decodeBytesHere(ffmpeg, bytes, name, 48_000),
            }
          : {}),
      },
      apple.account,
    );
    try {
      await bridge.pull();
    } finally {
      bridge.stop();
      await store.close?.();
    }
    return true;
  };

  const runners: Readonly<Record<SyncService, () => Promise<boolean>>> = {
    notes: syncNotes,
    reminders: syncReminders,
    locator: syncLocator,
    photos: syncPhotos,
    voice: syncVoice,
  };

  const tick = async (): Promise<void> => {
    if (busy || !canSync()) return;
    busy = true;
    try {
      await ensureNativeAuthLinked();
      const now = Date.now();
      for (const service of Object.keys(INTERVALS) as SyncService[]) {
        if (!canSync()) break;
        if (now - lastRun[service] < INTERVALS[service]) continue;
        try {
          const ran = await runners[service]();
          if (ran) lastRun[service] = Date.now();
        } catch (error) {
          lastRun[service] = Date.now();
          report(`Background iCloud sync (${service}): ${String(error)}`);
        }
      }
    } finally {
      busy = false;
    }
  };

  const scheduleSoon = (): void => {
    if (stopped || initialTimer !== undefined) return;
    initialTimer = setTimeout(() => {
      initialTimer = undefined;
      void tick();
    }, INITIAL_DELAY_MS);
    unref(initialTimer);
  };

  const unfollow = apple.account.follow((address) => {
    if (address) scheduleSoon();
  });
  const timer = setInterval(() => void tick(), TICK_MS);
  unref(timer);
  scheduleSoon();

  return () => {
    stopped = true;
    if (initialTimer !== undefined) clearTimeout(initialTimer);
    clearInterval(timer);
    unfollow();
    apple.stop();
  };
}
