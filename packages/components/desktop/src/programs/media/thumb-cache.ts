/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { parseClip, renderClipPosterDataUrl } from './clips.js';
import { fileOf, framesOf } from './formats/index.js';
import { bytesToDataUrl, formatDuration, mediaKindOf, mimeOf, type MediaBridge } from './types.js';
import { renderMarkupLayer } from '../viewer/markup/draw.js';
import { openPdf, paperOf } from '../viewer/pdf/paper.js';
import { isDocument, linesOf } from './preview.js';
import { effectivePageSize } from '../viewer/pdf/types.js';

export interface ThumbRecord {
  readonly src?: string;
  readonly duration?: string;
  readonly pageCount?: number;
  readonly lines?: readonly string[];
}

/** The longer side of the pictures, for sharp screens. */
const SIDE = 320;
const SMALL = 60_000;
const LARGEST = 80_000_000;
const KEPT = 400;
const AT_ONCE = 3;

const cache = new Map<string, ThumbRecord>();
const inflight = new Map<string, Promise<ThumbRecord>>();
/** How often each file has changed, and all of them together under no name. */
const versions = new Map<string, number>();
const versionListeners = new Set<() => void>();

export function invalidateThumbnails(id = ''): void {
  versions.set(id, (versions.get(id) ?? 0) + 1);
  for (const key of cache.keys()) if (id === '' || key.endsWith(`::${id}`)) cache.delete(key);
  for (const listener of versionListeners) listener();
}

const subscribeVersion = (listener: () => void): (() => void) => {
  versionListeners.add(listener);
  return () => versionListeners.delete(listener);
};
const versionOf = (id: string): string => `${versions.get('') ?? 0}.${versions.get(id) ?? 0}`;

async function decodeVideoPoster(bytes: Uint8Array, name: string): Promise<ThumbRecord> {
  const clip = parseClip(bytes);
  if (clip) {
    return {
      src: renderClipPosterDataUrl(clip, 180, 114),
      duration: formatDuration(clip.duration),
    };
  }
  if (typeof document === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) {
    return {};
  }
  const safe = new Uint8Array(bytes.byteLength);
  safe.set(bytes);
  const url = URL.createObjectURL(new Blob([safe], { type: mimeOf(name) }));
  try {
    return await new Promise<ThumbRecord>((resolve) => {
      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.preload = 'metadata';
      const finish = (rec: ThumbRecord): void => {
        video.src = '';
        resolve(rec);
      };
      video.onerror = () => finish({});
      video.onloadeddata = () => {
        const dur = Number.isFinite(video.duration) ? formatDuration(video.duration) : undefined;
        const capture = (): void => {
          const w = 180;
          const h = Math.max(
            80,
            Math.round((video.videoHeight / Math.max(1, video.videoWidth)) * w),
          );
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(video, 0, 0, w, h);
            try {
              finish({ src: canvas.toDataURL('image/png'), duration: dur });
              return;
            } catch {
              // ignore taint
            }
          }
          finish({ duration: dur });
        };
        if (video.duration > 0.4) {
          video.onseeked = capture;
          video.currentTime = Math.min(0.4, video.duration * 0.25);
        } else {
          capture();
        }
      };
      video.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function decodePdfPoster(bytes: Uint8Array): Promise<ThumbRecord> {
  const { pdf: doc } = await openPdf(bytes);
  const first = doc.pages[0];
  if (!first) return { pageCount: doc.pages.length };
  if (typeof document !== 'undefined') {
    const dim = effectivePageSize(first);
    const scale = SIDE / Math.max(dim.width, dim.height);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(dim.width * scale));
    canvas.height = Math.max(1, Math.round(dim.height * scale));
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const paper = await paperOf(first, scale);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      if (paper) ctx.drawImage(paper, 0, 0, canvas.width, canvas.height);
      renderMarkupLayer(ctx, first.markup, canvas.width, canvas.height, { unit: scale });
      try {
        const url = canvas.toDataURL('image/png');
        if (url.startsWith('data:image/png;base64,')) {
          return { src: url, pageCount: doc.pages.length };
        }
      } catch {
        // fallback below
      }
    }
  }
  return { pageCount: doc.pages.length };
}

/** A small copy: a list of photos would hold hundreds of megabytes otherwise. */
async function decodePhoto(source: Uint8Array, name: string): Promise<ThumbRecord> {
  const frames = await framesOf(source, name);
  // Of the sizes of an icon, the one that is just large enough.
  const frame = frames?.findLast(({ width }) => width >= SIDE) ?? frames?.[0];
  const { bytes, mime } = frame ? fileOf(frame) : { bytes: source, mime: mimeOf(name) };
  const plain = { src: bytesToDataUrl(bytes, mime) };
  // Small ones, drawings and what moves are shown as they are.
  if (bytes.length < SMALL || !/^image\/(png|jpeg|webp|avif|bmp)$/.test(mime)) return plain;
  if (typeof document === 'undefined' || typeof createImageBitmap !== 'function') return plain;
  const photo = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: mime }));
  const scale = Math.min(1, SIDE / Math.max(photo.width, photo.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(photo.width * scale));
  canvas.height = Math.max(1, Math.round(photo.height * scale));
  canvas.getContext('2d')?.drawImage(photo, 0, 0, canvas.width, canvas.height);
  if ('close' in photo) photo.close();
  const src = canvas.toDataURL('image/png');
  return src.startsWith('data:image/') ? { src } : plain;
}

async function loadThumb(id: string, name: string, bridge: MediaBridge): Promise<ThumbRecord> {
  const kind = mediaKindOf(name);
  if (kind === 'other' && !isDocument(name)) return {};
  const bytes = await bridge.read(id);
  if (bytes.length > LARGEST) return {};
  if (kind === 'image') return decodePhoto(bytes, name);
  if (kind === 'video') return decodeVideoPoster(bytes, name);
  if (kind === 'pdf') return decodePdfPoster(bytes);
  return { lines: await linesOf(name, bytes) };
}

/** Reads a few files at a time, and the last that were asked for first: those are in view. */
const queue: (() => Promise<void>)[] = [];
let busy = 0;
function next(): void {
  while (busy < AT_ONCE) {
    const job = queue.pop();
    if (!job) return;
    busy += 1;
    void job().finally(() => {
      busy -= 1;
      next();
    });
  }
}
const inTurn = (load: () => Promise<ThumbRecord>): Promise<ThumbRecord> =>
  new Promise((resolve, reject) => {
    queue.push(() => load().then(resolve, reject));
    next();
  });

function keep(key: string, record: ThumbRecord): void {
  cache.set(key, record);
  for (const old of cache.keys()) {
    if (cache.size <= KEPT) break;
    cache.delete(old);
  }
}

export function useThumbnail(
  id: string,
  name: string,
  bridge: MediaBridge,
  revision = 0,
): ThumbRecord | null {
  const version = React.useCallback(() => versionOf(id), [id]);
  const globalVer = React.useSyncExternalStore(subscribeVersion, version, version);
  const key = `${globalVer}:${revision}::${id}`;
  const [record, setRecord] = React.useState<ThumbRecord | null>(() => cache.get(key) ?? null);

  React.useEffect(() => {
    const hit = cache.get(key);
    if (hit) {
      setRecord(hit);
      return undefined;
    }
    let alive = true;
    const job =
      inflight.get(key) ??
      inTurn(() => loadThumb(id, name, bridge))
        .then((res) => {
          keep(key, res);
          inflight.delete(key);
          return res;
        })
        .catch(() => {
          inflight.delete(key);
          return {} as ThumbRecord;
        });
    inflight.set(key, job);
    void job.then((res) => {
      if (alive) setRecord(res);
    });
    return () => {
      alive = false;
    };
  }, [key, id, name, bridge]);

  return record;
}
