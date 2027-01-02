/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  applePhotos,
  freshApplePhotos,
  setApplePhotoDeleted,
  setApplePhotoFavorite,
  setApplePhotoHidden,
} from '../sync/apple/photos.js';
import type { AppleAccount, ImmichClient, PhotoRecord, UnifiedPhoto } from '../sync/index.js';
import type { PhotoCachePort } from './cache.js';

/** Coalesces concurrent expired CloudKit asset lookups into a single batched RPC. */
interface PendingRenew {
  readonly ids: Set<string>;
  readonly resolvers: Map<string, ((rec: PhotoRecord | undefined) => void)[]>;
  timer?: ReturnType<typeof setTimeout>;
}
const renewQueues = new WeakMap<AppleAccount, PendingRenew>();

function renewBatched(
  apple: AppleAccount,
  sourceId: string,
  onRenewed?: (records: readonly PhotoRecord[]) => void,
): Promise<PhotoRecord | undefined> {
  let queue = renewQueues.get(apple);
  if (!queue) {
    queue = { ids: new Set(), resolvers: new Map() };
    renewQueues.set(apple, queue);
  }
  const active = queue;
  active.ids.add(sourceId);
  return new Promise((resolve) => {
    const list = active.resolvers.get(sourceId) ?? [];
    list.push(resolve);
    active.resolvers.set(sourceId, list);
    if (active.timer !== undefined) return;
    active.timer = setTimeout(() => {
      active.timer = undefined;
      const ids = [...active.ids];
      const waiters = new Map(active.resolvers);
      active.ids.clear();
      active.resolvers.clear();
      void freshApplePhotos(apple, ids)
        .then((map) => {
          if (map.size > 0) onRenewed?.([...map.values()]);
          for (const [id, cbs] of waiters) {
            const rec = map.get(id);
            for (const cb of cbs) cb(rec);
          }
        })
        .catch(() => {
          for (const cbs of waiters.values()) for (const cb of cbs) cb(undefined);
        });
    }, 35);
  });
}

/** LIFO concurrency limiter so visible tiles load first without saturating TLS/CPU. */
export class LifoLimiter {
  private active = 0;
  private readonly waiting: (() => void)[] = [];

  constructor(private readonly max: number) {}

  run<T>(task: () => Promise<T>): Promise<T> {
    return new Promise((resolve, reject) => {
      const exec = (): void => {
        this.active += 1;
        void task()
          .then(resolve, reject)
          .finally(() => {
            this.active -= 1;
            const next = this.waiting.pop();
            if (next) next();
          });
      };
      if (this.active < this.max) exec();
      else this.waiting.push(exec);
    });
  }
}

/** Do not mistake the first all-known page for a complete local library. */
export async function scanPhotos(
  apple: AppleAccount,
  cache: PhotoCachePort | undefined,
  full: boolean,
  current: () => readonly PhotoRecord[],
  update: (rows: readonly PhotoRecord[]) => void,
): Promise<void> {
  const owner = apple.state.state().address;
  const initial = current();
  const saved = full || !initial.length ? undefined : cache?.iCloudCoverage?.();
  const complete = saved === 'complete';
  const merged = new Map(initial.map((row) => [row.sourceId, row]));
  let rank = 0;
  let lastWrite = typeof saved === 'number' ? saved : 0;
  let lastCheckpointAt = 0;
  const visibleIds = new Set<string>();
  const hiddenIds = new Set<string>();
  if (complete) for (const row of initial) (row.hidden ? hiddenIds : visibleIds).add(row.sourceId);
  let pending = 0;
  let changed = false;
  let visible = initial;
  const publish = () => {
    if (!pending) return;
    visible = [...merged.values()];
    update(visible);
    pending = 0;
  };
  try {
    for await (const page of applePhotos(apple, {
      ...(complete ? { stopAfterKnownIds: visibleIds, knownHiddenIds: hiddenIds } : {}),
      ...(typeof saved === 'number' ? { resume: saved } : {}),
      onRank: (next) => {
        rank = next;
      },
    })) {
      if (apple.state.state().address !== owner) return;
      // Keep local changes to Hidden made while the scan was in flight.
      if (visible !== current()) {
        visible = current();
        for (const row of visible)
          if (merged.get(row.sourceId)?.hidden !== row.hidden) merged.set(row.sourceId, row);
      }
      for (const row of page) {
        const old = merged.get(row.sourceId);
        if (
          complete &&
          old &&
          row.changeTag &&
          row.changeTag === old.changeTag &&
          !!row.hidden === !!old.hidden
        )
          continue;
        merged.set(row.sourceId, row);
        pending++;
        changed = true;
      }
      // Publish early batches promptly, then coalesce on large libraries to avoid UI stalls.
      if (visible.length < 300 || pending >= Math.max(400, visible.length / 8)) publish();
      // Scale disk checkpoints with library size + time so 40k+ photo libraries do not rewrite
      // a 60 MB JSON index every 300 items (which otherwise spikes JS heap to gigabytes).
      const now = Date.now();
      const firstCheckpoint = lastWrite === 0 && rank >= 100;
      const adaptiveStep = Math.max(1500, Math.floor(merged.size / 3));
      if (
        !complete &&
        (firstCheckpoint || (rank - lastWrite >= adaptiveStep && now - lastCheckpointAt >= 20_000))
      ) {
        publish();
        await cache?.writeIndex('icloud', visible, rank);
        lastWrite = rank;
        lastCheckpointAt = Date.now();
      }
    }
  } catch (error) {
    if (apple.state.state().address === owner && changed) {
      publish();
      await cache?.writeIndex('icloud', visible, complete ? 'complete' : Math.max(lastWrite, rank));
    }
    throw error;
  }
  if (apple.state.state().address !== owner) return;
  publish();
  if (changed || !complete) await cache?.writeIndex('icloud', visible, 'complete');
}

export async function fetchPhoto(
  apple: AppleAccount | undefined,
  photo: UnifiedPhoto,
  small: boolean,
  get: typeof fetch = fetch,
  onRenewed?: (records: readonly PhotoRecord[]) => void,
): Promise<Response> {
  const url = small
    ? photo.primaryThumbnailUrl
    : (photo.primaryOriginalUrl ?? photo.primaryThumbnailUrl);
  const ref = photo.refs.find((one) => one.source === 'icloud');
  let response = url ? await get(url) : undefined;
  if (response?.ok) return response;
  if (
    apple?.has('ckdatabasews') &&
    ref &&
    (!response || [400, 401, 403, 404, 410].includes(response.status))
  ) {
    const renewed = await renewBatched(apple, ref.sourceId, onRenewed);
    if (renewed && (!renewed.hidden || photo.hidden)) {
      const next = small ? renewed.thumbnailUrl : (renewed.originalUrl ?? renewed.thumbnailUrl);
      if (next && next !== url) response = await get(next);
    }
  }
  if (!response?.ok)
    throw new Error(`The photo did not come (${response?.status ?? 'unavailable'}).`);
  return response;
}

/** Merges refreshed CloudKit asset URLs/changeTags back into an existing record list. */
export function applyRenewedPhotos(
  existing: readonly PhotoRecord[],
  renewed: readonly PhotoRecord[],
): { readonly records: readonly PhotoRecord[]; readonly changed: boolean } {
  if (renewed.length === 0) return { records: existing, changed: false };
  const byId = new Map(renewed.map((rec) => [rec.sourceId, rec]));
  let changed = false;
  const records = existing.map((rec) => {
    const fresh = byId.get(rec.sourceId);
    if (!fresh) return rec;
    changed = true;
    return {
      ...rec,
      ...(fresh.thumbnailUrl ? { thumbnailUrl: fresh.thumbnailUrl } : {}),
      ...(fresh.previewUrl ? { previewUrl: fresh.previewUrl } : {}),
      ...(fresh.originalUrl ? { originalUrl: fresh.originalUrl } : {}),
      ...(fresh.changeTag ? { changeTag: fresh.changeTag } : {}),
    };
  });
  return { records, changed };
}

/** Gently pre-populates disk cache with the newest non-hidden iCloud thumbnails (low concurrency). */
export async function warmICloudThumbnails(
  apple: AppleAccount,
  cache: PhotoCachePort,
  records: readonly PhotoRecord[],
  options?: {
    readonly limit?: number;
    readonly fetchFn?: typeof fetch;
    readonly signal?: AbortSignal;
  },
): Promise<void> {
  const limit = options?.limit ?? 80;
  const get = options?.fetchFn ?? fetch;
  const newest = records
    .filter((r) => !r.hidden && r.thumbnailUrl)
    .toSorted((a, b) => b.takenAt - a.takenAt)
    .slice(0, limit);
  let idx = 0;
  const worker = async (): Promise<void> => {
    while (idx < newest.length) {
      if (options?.signal?.aborted) return;
      const rec = newest[idx++];
      if (!rec || !rec.thumbnailUrl) continue;
      if (cache.peekPath?.('thumb', rec.id, false)) continue;
      const hit = await cache.get('thumb', rec.id, false).catch(() => null);
      if (hit) continue;
      try {
        let res = await get(rec.thumbnailUrl);
        if (
          !res.ok &&
          apple.has('ckdatabasews') &&
          [400, 401, 403, 404, 410].includes(res.status)
        ) {
          const renewed = await renewBatched(apple, rec.sourceId);
          if (renewed?.thumbnailUrl) res = await get(renewed.thumbnailUrl);
        }
        if (!res.ok) continue;
        const bytes = new Uint8Array(await res.arrayBuffer());
        const mime = res.headers.get('content-type') || 'image/jpeg';
        await cache.put('thumb', rec.id, bytes, mime, false);
      } catch {
        // Best-effort background warm-up; never disrupt the user.
      }
    }
  };
  await Promise.all([worker(), worker()]);
}

/** Pushes hidden / favorite / deleted flag changes back to iCloud & Immich and returns updated iCloud records. */
export async function pushPhotoFlag(options: {
  readonly apple: AppleAccount | undefined;
  readonly immich: ImmichClient | null;
  readonly photos: readonly UnifiedPhoto[];
  readonly icloudRecords: readonly PhotoRecord[];
  readonly field: 'hidden' | 'favorite' | 'deleted';
  readonly value: boolean;
}): Promise<readonly PhotoRecord[] | null> {
  const { apple, immich, photos, icloudRecords, field, value } = options;
  const icloudAssets: { readonly sourceId: string; readonly changeTag?: string }[] = [];
  const immichIds: string[] = [];
  for (const photo of photos) {
    for (const ref of photo.refs) {
      if (ref.source === 'icloud') {
        icloudAssets.push({
          sourceId: ref.sourceId,
          ...(ref.changeTag ? { changeTag: ref.changeTag } : {}),
        });
      } else if (ref.source === 'immich') immichIds.push(ref.sourceId);
    }
  }
  let nextRecords: readonly PhotoRecord[] | null = null;
  const jobs: Promise<unknown>[] = [];
  if (icloudAssets.length > 0 && apple?.state.state().step === 'in') {
    const call =
      field === 'hidden'
        ? setApplePhotoHidden(apple, icloudAssets, value)
        : field === 'favorite'
          ? setApplePhotoFavorite(apple, icloudAssets, value)
          : setApplePhotoDeleted(apple, icloudAssets, value);
    jobs.push(
      call
        .then((tags) => {
          if (tags.size === 0) return;
          const changed = new Set(icloudAssets.map((a) => a.sourceId));
          nextRecords = icloudRecords.map((rec) =>
            changed.has(rec.sourceId)
              ? {
                  ...rec,
                  ...(field === 'hidden' ? { hidden: value } : {}),
                  ...(field === 'favorite' ? { favorite: value } : {}),
                  ...(tags.get(rec.sourceId) ? { changeTag: tags.get(rec.sourceId) } : {}),
                }
              : rec,
          );
        })
        .catch((err) => console.error(`Photos iCloud ${field} sync failed: ${String(err)}`)),
    );
  }
  if (immichIds.length > 0 && immich) {
    if (field === 'hidden') jobs.push(immich.setArchived(immichIds, value).catch(() => undefined));
    else if (field === 'favorite')
      jobs.push(immich.setFavorite(immichIds, value).catch(() => undefined));
  }
  await Promise.all(jobs);
  return nextRecords;
}
