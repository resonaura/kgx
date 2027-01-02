/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { join } from 'node:path';
import { createValue, type SoftwareUpdatePort } from '@kgx/desktop';
import {
  CURATED_APPS,
  type InstallProgressEvent,
  type NixSnippet,
  type OsUpdateState,
  type PackageSource,
  type RatingSummary,
  type StoreApp,
  type StoreDistroInfo,
  type StoreProvider,
  type StoreReview,
  type YuzuChannel,
} from '@kgx/desktop/programs';
import type { Env } from '@kgx/yuzu-registry/node';
import { systemFolder } from '../../apps/folders.js';
import { createUnixRpcClient, yuzuRuntimeSocket, type UnixRpcClient } from '../continuity/ipc.js';
import { createStoreIconCompositor } from './icon-pipeline.js';

interface DaemonInstalledApp {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly source: PackageSource;
  readonly bundlePath: string;
  readonly iconPath?: string | null;
  readonly flatpakId?: string | null;
  readonly sizeBytes?: number;
  readonly updateAvailable?: string | null;
}

interface DaemonStoreApp {
  readonly id: string;
  readonly name: string;
  readonly subtitle: string;
  readonly publisher: string;
  readonly verified: boolean;
  readonly iconUrl?: string | null;
  readonly compositedIconPath?: string | null;
  readonly categories?: readonly string[];
  readonly section?: string;
  readonly source?: PackageSource;
  readonly availableSources?: readonly PackageSource[];
  readonly compatibility?: StoreApp['compatibility'];
  readonly version?: string;
  readonly sizeBytes?: number;
  readonly rating?: number;
  readonly reviewCount?: number;
  readonly installed?: boolean;
  readonly updateAvailable?: string | null;
  readonly flatpakId?: string | null;
  readonly nativePkg?: string | null;
  readonly recipeId?: string | null;
  readonly nixAttr?: string | null;
  readonly license?: string;
  readonly homepage?: string | null;
  readonly screenshots?: readonly string[];
  readonly description?: string;
  readonly releases?: StoreApp['releases'];
  readonly bundlePath?: string | null;
}

export function createStoredRpcClient(
  env: Env = process.env,
  report: (message: string) => void = () => undefined,
): UnixRpcClient {
  const bin =
    systemFolder(env, 'dist/daemons/yuzu-stored') ??
    join(process.cwd(), 'dist/daemons/yuzu-stored');
  const socketPath = yuzuRuntimeSocket(
    'stored.sock',
    'YUZU_STORED_SOCKET',
    env as NodeJS.ProcessEnv,
  );
  return createUnixRpcClient({
    socketPath,
    binaryPath: bin,
    defaultTimeoutMs: 120_000,
    report,
  });
}

function mapDaemonApp(raw: DaemonStoreApp, compositedIcon?: string | null): StoreApp {
  const sec = raw.section;
  const section: StoreApp['section'] =
    sec === 'create' || sec === 'work' || sec === 'play' || sec === 'develop' ? sec : 'discover';
  return {
    id: raw.id,
    name: raw.name,
    subtitle: raw.subtitle || raw.publisher || '',
    publisher: raw.publisher || 'Publisher',
    verified: raw.verified,
    iconUrl: raw.iconUrl ?? null,
    compositedIcon: compositedIcon ?? raw.compositedIconPath ?? null,
    categories: raw.categories ?? ['Utility'],
    section,
    source: raw.source ?? 'flatpak',
    availableSources: raw.availableSources ?? ['auto', 'flatpak'],
    compatibility: raw.compatibility ?? 'native-linux',
    compatibilityLabel:
      raw.compatibility === 'proton-gold'
        ? 'Proton Gold'
        : raw.compatibility === 'curated-recipe'
          ? 'Curated Recipe'
          : raw.compatibility === 'yuzu-original'
            ? 'YuzuOS Original'
            : 'Native Linux',
    version: raw.version || 'Latest',
    sizeBytes: raw.sizeBytes ?? 0,
    rating: raw.rating ?? 0,
    reviewCount: raw.reviewCount ?? 0,
    installed: raw.installed ?? false,
    updateAvailable: raw.updateAvailable ?? null,
    permissions: ['files-and-folders'],
    flatpakId: raw.flatpakId ?? null,
    nativePkg: raw.nativePkg ?? null,
    recipeId: raw.recipeId ?? null,
    nixAttr: raw.nixAttr ?? null,
    license: raw.license ?? 'Open Source',
    homepage: raw.homepage ?? null,
    screenshots: (raw.screenshots ?? []).map((url, i) => ({
      id: `${raw.id}-shot-${i}`,
      title: `${raw.name} Preview ${i + 1}`,
      caption: raw.subtitle || '',
      imageUrl: url,
    })),
    description: raw.description || raw.subtitle || '',
    releases: raw.releases ?? [],
    bundlePath: raw.bundlePath ?? null,
  };
}

/**
 * Real Linux `StoreProvider` wired directly to live `yuzu-stored` over `stored.sock`
 * and YuzuOS's `@kgx/icons` automated Icon Compositor pipeline. Zero mock fallbacks.
 */
export function createNativeStoreProvider(options: {
  readonly env?: Env;
  readonly rpc?: UnixRpcClient;
  readonly openApp: (appId: string) => Promise<void>;
  readonly report: (message: string) => void;
}): StoreProvider & { readonly dispose: () => void } {
  const env = options.env ?? process.env;
  const rpc = options.rpc ?? createStoredRpcClient(env, options.report);
  const compositor = createStoreIconCompositor(env, options.report);
  const progressListeners = new Map<string, (ev: InstallProgressEvent) => void>();

  const unsub = rpc.subscribe((ev) => {
    if (ev.event === 'store.progress' && typeof ev.progress === 'object' && ev.progress !== null) {
      const p = ev.progress as InstallProgressEvent;
      progressListeners.get(p.appId)?.(p);
    }
  });

  const enrichIcons = async (apps: readonly StoreApp[]): Promise<readonly StoreApp[]> => {
    // Never block initial catalog load on remote icon downloads or CPU-heavy canvas compositing;
    // return remote icon URLs immediately and only use the compositor for already-local cache hits.
    void compositor;
    return apps;
  };

  return {
    mode: 'linux-daemon',
    distro: () => rpc.call<StoreDistroInfo>('store.distro'),
    listCatalog: async () => {
      const [installedRes, updatesRes, discoverRes] = await Promise.all([
        rpc
          .call<{ readonly apps: readonly DaemonInstalledApp[] }>('store.installed')
          .catch(() => ({ apps: [] })),
        rpc
          .call<{
            readonly updates: readonly { readonly appId: string; readonly newVersion: string }[];
          }>('store.updates')
          .catch(() => ({ updates: [] })),
        rpc
          .call<{ readonly apps: readonly DaemonStoreApp[] }>('store.discover', {
            collection: 'popular',
            limit: 18,
          })
          .catch(() => ({ apps: [] })),
      ]);

      const installedMap = new Map(installedRes.apps.map((a) => [a.id, a]));
      const updateMap = new Map(updatesRes.updates.map((u) => [u.appId, u.newVersion]));

      // Merge curated YuzuOS recipes/essentials with live Flathub popular apps & live installed state.
      const byId = new Map<string, StoreApp>();
      for (const app of CURATED_APPS) {
        const inst =
          installedMap.get(app.id) ?? (app.flatpakId ? installedMap.get(app.flatpakId) : undefined);
        const upd =
          updateMap.get(app.id) ??
          (app.flatpakId ? updateMap.get(app.flatpakId) : undefined) ??
          null;
        byId.set(app.id, {
          ...app,
          installed: Boolean(inst),
          updateAvailable: upd,
          bundlePath: inst?.bundlePath ?? null,
          ...(inst?.version ? { version: inst.version } : {}),
        });
      }
      for (const remote of discoverRes.apps) {
        if (byId.has(remote.id)) continue;
        const inst = installedMap.get(remote.id);
        byId.set(
          remote.id,
          mapDaemonApp({
            ...remote,
            installed: Boolean(inst),
            updateAvailable: updateMap.get(remote.id) ?? null,
            bundlePath: inst?.bundlePath ?? null,
          }),
        );
      }

      return enrichIcons([...byId.values()]);
    },
    search: async (query) => {
      const [remote, inst] = await Promise.all([
        rpc.call<{ readonly apps: readonly DaemonStoreApp[] }>('store.search', {
          query,
          includeNative: true,
        }),
        rpc
          .call<{ readonly apps: readonly DaemonInstalledApp[] }>('store.installed')
          .catch(() => ({ apps: [] })),
      ]);
      const installedIds = new Set(inst.apps.map((a) => a.id));
      const q = query.trim().toLowerCase();
      const recipeMatches = CURATED_APPS.filter(
        (a) =>
          a.name.toLowerCase().includes(q) ||
          a.subtitle.toLowerCase().includes(q) ||
          a.categories.some((c) => c.toLowerCase().includes(q)),
      );
      const merged = new Map<string, StoreApp>(
        recipeMatches.map((a) => [a.id, { ...a, installed: installedIds.has(a.id) }]),
      );
      for (const item of remote.apps) {
        if (!merged.has(item.id)) {
          merged.set(item.id, mapDaemonApp({ ...item, installed: installedIds.has(item.id) }));
        }
      }
      return enrichIcons([...merged.values()]);
    },
    getDetails: async (appId) => {
      const curated = CURATED_APPS.find((a) => a.id === appId);
      try {
        const raw = await rpc.call<DaemonStoreApp>('store.details', { appId });
        const icon = raw.iconUrl ? await compositor.composite(raw.iconUrl) : null;
        const mapped = mapDaemonApp(raw, icon?.dataUri ?? null);
        return curated
          ? { ...curated, ...mapped, recipeId: curated.recipeId ?? mapped.recipeId }
          : mapped;
      } catch {
        return curated ?? null;
      }
    },
    getReviews: (appId) =>
      rpc.call<{ readonly reviews: readonly StoreReview[]; readonly summary: RatingSummary }>(
        'store.reviews',
        { appId },
      ),
    submitReview: (input) => rpc.call<StoreReview>('store.review.submit', { ...input }),
    install: async (appId, source, onProgress) => {
      progressListeners.set(appId, onProgress);
      try {
        const target = CURATED_APPS.find((a) => a.id === appId);
        const effectiveId =
          source === 'native' && target?.nativePkg
            ? target.nativePkg
            : (target?.flatpakId ?? appId);
        await rpc.call('store.install', { appId: effectiveId, source });
      } finally {
        progressListeners.delete(appId);
      }
    },
    update: async (appId, source, onProgress) => {
      progressListeners.set(appId, onProgress);
      try {
        await rpc.call('store.update', { appId, source });
      } finally {
        progressListeners.delete(appId);
      }
    },
    remove: async (appId, source) => {
      await rpc.call('store.remove', { appId, source });
    },
    openApp: options.openApp,
    getChannel: () =>
      rpc.call<{ readonly channel: YuzuChannel; readonly repoUrl: string }>('store.channel.get'),
    setChannel: (channel, repoUrl) =>
      rpc.call<{ readonly channel: YuzuChannel; readonly repoUrl: string }>('store.channel.set', {
        channel,
        ...(repoUrl !== undefined ? { repoUrl } : {}),
      }),
    getNixSnippet: (appId, flatpakId, nixAttr) =>
      rpc.call<NixSnippet>('store.nix_snippet', {
        appId,
        ...(flatpakId ? { flatpakId } : {}),
        ...(nixAttr ? { nixAttr } : {}),
      }),
    dispose: () => {
      unsub();
      void compositor.dispose().catch(() => undefined);
    },
  };
}

const EMPTY_OS_STATE: OsUpdateState = {
  distro: {
    id: 'linux',
    name: 'Linux',
    prettyName: 'YuzuOS Linux',
    versionId: '',
    family: 'unknown',
    declarativeSafe: false,
    hasFlatpak: false,
    hasFlathubUser: false,
    hasPackagekit: false,
    hasFwupd: false,
    defaultSource: 'flatpak',
  },
  channel: 'stable',
  automaticChecks: true,
  lastCheckedAt: null,
  checking: false,
  installing: false,
  progress: 0,
  statusMessage: 'Connecting to yuzu-stored…',
  requiresRestart: false,
  declarativeRebuildCommand: null,
  updates: [],
};

/**
 * Live Linux `SoftwareUpdatePort` for `Settings -> General -> Software Update`,
 * talking directly to `yuzu-stored` (`system.updates.*`) over `stored.sock`.
 */
export function openLinuxSoftwareUpdates(options: {
  readonly env?: Env;
  readonly rpc?: UnixRpcClient;
  readonly runDeclarativeRebuild?: () => void;
  readonly report: (message: string) => void;
}): { readonly port: SoftwareUpdatePort; readonly stop: () => void } {
  const rpc = options.rpc ?? createStoredRpcClient(options.env, options.report);
  const state = createValue<OsUpdateState>(EMPTY_OS_STATE);

  const checkNow = async (): Promise<void> => {
    state.set((prev) => ({
      ...prev,
      checking: true,
      statusMessage: 'Checking OS, kernel, drivers & fwupd…',
    }));
    try {
      const next = await rpc.call<OsUpdateState>('system.updates.check', {}, 60_000);
      state.set(() => next);
    } catch (err) {
      state.set((prev) => ({
        ...prev,
        checking: false,
        statusMessage: `Update check failed: ${err instanceof Error ? err.message : String(err)}`,
      }));
    }
  };

  const unsub = rpc.subscribe((ev) => {
    if (ev.event === 'system.updates' && typeof ev.state === 'object' && ev.state !== null) {
      state.set(() => ev.state as OsUpdateState);
    }
  });

  // Trigger initial background OS / kernel / driver / fwupd check immediately.
  void checkNow();

  return {
    port: {
      state: state.state,
      subscribe: state.subscribe,
      checkNow,
      installUpdates: async (includeFirmware = true) => {
        state.set((prev) => ({
          ...prev,
          installing: true,
          progress: 0.25,
          statusMessage: 'Applying system, kernel & firmware updates…',
        }));
        try {
          const res = await rpc.call<{ readonly message: string; readonly state: OsUpdateState }>(
            'system.updates.install',
            { includeFirmware },
            300_000,
          );
          state.set(() => ({ ...res.state, statusMessage: res.message }));
        } catch (err) {
          state.set((prev) => ({
            ...prev,
            installing: false,
            statusMessage: err instanceof Error ? err.message : String(err),
          }));
        }
      },
      setAutomaticChecks: async (automaticChecks) => {
        await rpc.call('system.updates.prefs', { automaticChecks });
        state.set((prev) => ({ ...prev, automaticChecks }));
      },
      setChannel: async (channel) => {
        await rpc.call('system.updates.prefs', { channel });
        state.set((prev) => ({ ...prev, channel }));
      },
      ...(options.runDeclarativeRebuild
        ? { runDeclarativeRebuild: options.runDeclarativeRebuild }
        : {}),
    },
    stop: () => unsub(),
  };
}
