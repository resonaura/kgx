/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { parseClip, renderClipPosterDataUrl } from './clips.js';
import { bytesToDataUrl, formatDuration, mediaKindOf, mimeOf, type MediaBridge } from './types.js';
import { renderMarkupLayer } from '../viewer/markup.js';
import { renderPdfPageContent } from '../viewer/pdf/content.js';
import { parsePdf } from '../viewer/pdf/parser.js';
import { effectivePageSize } from '../viewer/pdf/types.js';

export interface ThumbRecord {
  readonly src?: string;
  readonly duration?: string;
  readonly pageCount?: number;
  readonly lines?: readonly string[];
}

const cache = new Map<string, ThumbRecord>();
const inflight = new Map<string, Promise<ThumbRecord>>();
let cacheVersion = 0;
const versionListeners = new Set<() => void>();

export function invalidateThumbnails(id?: string): void {
  if (id) {
    for (const key of cache.keys()) {
      if (key.endsWith(`::${id}`)) cache.delete(key);
    }
  } else {
    cache.clear();
  }
  cacheVersion += 1;
  for (const listener of versionListeners) listener();
}

const subscribeVersion = (listener: () => void): (() => void) => {
  versionListeners.add(listener);
  return () => versionListeners.delete(listener);
};
const snapshotVersion = (): number => cacheVersion;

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
  const doc = await parsePdf(bytes);
  const first = doc.pages[0];
  if (!first) return { pageCount: doc.pages.length };
  if (typeof document !== 'undefined') {
    const dim = effectivePageSize(first);
    const scale = 160 / Math.max(dim.width, dim.height);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(dim.width * scale));
    canvas.height = Math.max(1, Math.round(dim.height * scale));
    const ctx = canvas.getContext('2d');
    if (ctx) {
      renderPdfPageContent(ctx, first, scale);
      renderMarkupLayer(ctx, first.markup, canvas.width, canvas.height);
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

async function loadThumb(id: string, name: string, bridge: MediaBridge): Promise<ThumbRecord> {
  const kind = mediaKindOf(name);
  const bytes = await bridge.read(id);
  if (kind === 'image') return { src: bytesToDataUrl(bytes, mimeOf(name)) };
  if (kind === 'video') return decodeVideoPoster(bytes, name);
  if (kind === 'pdf') return decodePdfPoster(bytes);
  if (kind === 'text') {
    const text = new TextDecoder().decode(bytes.subarray(0, 1024));
    return {
      lines: text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
        .slice(0, 6),
    };
  }
  return {};
}

export function useThumbnail(
  id: string,
  name: string,
  bridge: MediaBridge,
  revision = 0,
): ThumbRecord | null {
  const globalVer = React.useSyncExternalStore(subscribeVersion, snapshotVersion, snapshotVersion);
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
      loadThumb(id, name, bridge)
        .then((res) => {
          cache.set(key, res);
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
