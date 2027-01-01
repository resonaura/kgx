/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { CaptureRect, DesktopShell } from '@kgx/desktop';
import type { Compositor } from '@kgx/spaces';
import type { IpcService } from '@kgx/yuzu-host';

export const DRM_PROTECT_TOPIC = 'drm:content-protected';

export interface DrmContentGuard {
  /** Attaches the live DesktopShell so redaction rects track exact on-screen window geometry. */
  readonly attachShell: (shell: DesktopShell) => void;
  /** Returns screen-space rects of all visible DRM-protected windows (e.g. Photos Hidden). */
  readonly protectedRects: () => readonly CaptureRect[];
  /** True if the requested capture rect is wholly covered by a DRM-protected window. */
  readonly blocksRect: (rect: CaptureRect) => boolean;
  readonly stop: () => void;
}

function matchesProtectedApp(appId: string | undefined, activeApps: ReadonlySet<string>): boolean {
  if (!appId) return false;
  if (activeApps.has(appId)) return true;
  for (const active of activeApps) {
    if (appId.startsWith(`${active}.`)) return true;
  }
  return false;
}

/**
 * Tracks OS-level DRM / content-protection flags announced by apps over shell IPC so screenshots,
 * screen recordings, and AirPlay/Chromecast streams paint solid black over protected windows
 * (Netflix-style DRM blackout).
 */
export function createDrmContentGuard(
  ipc: Pick<IpcService, 'on'>,
  compositor: Pick<Compositor, 'state' | 'subscribe'> | undefined,
): DrmContentGuard {
  const activeApps = new Set<string>();
  const seenOpen = new Set<string>();
  let shell: DesktopShell | null = null;

  const unsubIpc = ipc.on(DRM_PROTECT_TOPIC, (payload) => {
    if (typeof payload !== 'object' || payload === null) return;
    const raw = Reflect.get(payload, 'data');
    const body = typeof raw === 'object' && raw !== null ? raw : payload;
    const from = Reflect.get(payload, 'from');
    const rawAppId = Reflect.get(body, 'appId');
    const appId = typeof rawAppId === 'string' && rawAppId ? rawAppId : typeof from === 'string' ? from : '';
    const on = Reflect.get(body, 'protected');
    if (!appId) return;
    if (on === true) activeApps.add(appId);
    else {
      activeApps.delete(appId);
      seenOpen.delete(appId);
    }
  });

  const unsubComp = compositor?.subscribe(() => {
    if (activeApps.size === 0) return;
    const open = new Set(compositor.state().windows.map((w) => w.appId).filter((v): v is string => Boolean(v)));
    for (const id of activeApps) {
      if (open.has(id)) {
        seenOpen.add(id);
      } else if (seenOpen.has(id)) {
        activeApps.delete(id);
        seenOpen.delete(id);
      }
    }
  });

  const protectedRects = (): readonly CaptureRect[] => {
    if (activeApps.size === 0) return [];
    const out: CaptureRect[] = [];
    const coveredIds = new Set<number>();
    if (shell) {
      const { desktop } = shell.state();
      const activeSpaces = new Set(Object.values(desktop.current));
      for (const win of Object.values(desktop.windows)) {
        if (win.minimized) continue;
        if (win.space !== 'everywhere' && !activeSpaces.has(win.space)) continue;
        if (matchesProtectedApp(win.app, activeApps)) {
          out.push({ x: win.rect.x, y: win.rect.y, width: win.rect.width, height: win.rect.height });
          coveredIds.add(win.id);
        }
      }
    }
    if (compositor) {
      for (const w of compositor.state().windows) {
        if (coveredIds.has(w.id) || w.minimized) continue;
        if (matchesProtectedApp(w.appId, activeApps) && w.width > 0 && w.height > 0) {
          out.push({ x: w.x, y: w.y, width: w.width, height: w.height });
        }
      }
    }
    return out;
  };

  const blocksRect = (rect: CaptureRect): boolean => {
    for (const p of protectedRects()) {
      const ix = Math.max(rect.x, p.x);
      const iy = Math.max(rect.y, p.y);
      const iw = Math.min(rect.x + rect.width, p.x + p.width) - ix;
      const ih = Math.min(rect.y + rect.height, p.y + p.height) - iy;
      if (iw > 0 && ih > 0 && iw * ih >= rect.width * rect.height * 0.85) return true;
    }
    return false;
  };

  return {
    attachShell: (next) => {
      shell = next;
    },
    protectedRects,
    blocksRect,
    stop: () => {
      unsubIpc();
      unsubComp?.();
      activeApps.clear();
      seenOpen.clear();
      shell = null;
    },
  };
}

/** Builds ffmpeg `drawbox` filters to black out DRM-protected windows in recorded/cast video. */
export function drmDrawboxFilters(
  protectedRects: readonly CaptureRect[],
  originX: number,
  originY: number,
  scaleX: number,
  frameW: number,
  frameH: number,
  scaleY = scaleX,
): readonly string[] {
  const filters: string[] = [];
  for (const r of protectedRects) {
    const x = Math.max(0, Math.round((r.x - originX) * scaleX));
    const y = Math.max(0, Math.round((r.y - originY) * scaleY));
    const x2 = Math.min(frameW, Math.round((r.x + r.width - originX) * scaleX));
    const y2 = Math.min(frameH, Math.round((r.y + r.height - originY) * scaleY));
    const w = x2 - x;
    const h = y2 - y;
    if (w > 0 && h > 0) filters.push(`drawbox=x=${x}:y=${y}:w=${w}:h=${h}:color=black:t=fill`);
  }
  return filters;
}

/** Blacks out every pixel inside DRM-protected windows directly in a cropped RGBA screenshot buffer. */
export function redactRgbaForDrm(
  rgba: Uint8Array,
  frameW: number,
  frameH: number,
  cropOriginX: number,
  cropOriginY: number,
  scaleX: number,
  protectedRects: readonly CaptureRect[],
  scaleY = scaleX,
): void {
  for (const r of protectedRects) {
    const x0 = Math.max(0, Math.floor((r.x - cropOriginX) * scaleX));
    const y0 = Math.max(0, Math.floor((r.y - cropOriginY) * scaleY));
    const x1 = Math.min(frameW, Math.ceil((r.x + r.width - cropOriginX) * scaleX));
    const y1 = Math.min(frameH, Math.ceil((r.y + r.height - cropOriginY) * scaleY));
    for (let y = y0; y < y1; y += 1) {
      let off = (y * frameW + x0) * 4;
      for (let x = x0; x < x1; x += 1) {
        rgba[off] = 0;
        rgba[off + 1] = 0;
        rgba[off + 2] = 0;
        rgba[off + 3] = 255;
        off += 4;
      }
    }
  }
}
