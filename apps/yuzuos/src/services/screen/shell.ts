/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createConnection, type Socket } from 'node:net';
import type { Compositor, CompositorCapture, CompositorOutput } from '@kgx/spaces';
import type { IpcService } from '@kgx/yuzu-host';
import { fields } from '../bus.js';
import { redactRgbaForDrm, type DrmContentGuard } from '../privacy/drm-guard.js';

export const SCREEN_METER_TOPIC = 'yuzu:screen-meter';

const CAPTURE_ID = 'yuzu-color-meter';
const IDLE_STOP_MS = 6000;
const CAPTURE_WAIT_MS = 3000;
const MAX_PATCH = 128;

interface ActiveCapture {
  readonly outputName: string;
  width: number;
  height: number;
  scaleX: number;
  scaleY: number;
  originX: number;
  originY: number;
  isBgra: boolean;
  latest: Buffer<ArrayBufferLike> | null;
  socket: Socket | null;
}

export interface ScreenMeterOptions {
  readonly ipc: Pick<IpcService, 'on' | 'send'>;
  readonly compositor: Compositor;
  readonly drmGuard?: DrmContentGuard | undefined;
  readonly report: (message: string) => void;
}

function activeOutputs(compositor: Compositor): readonly CompositorOutput[] {
  return (compositor.state().outputs ?? []).filter((o) => o.dpms);
}

function pickOutput(
  compositor: Compositor,
  pointer: readonly [number, number] | null,
): CompositorOutput | undefined {
  const outputs = activeOutputs(compositor);
  if (pointer) {
    const [px, py] = pointer;
    const hit = outputs.find(
      (o) => px >= o.x && px < o.x + o.width && py >= o.y && py < o.y + o.height,
    );
    if (hit) return hit;
  }
  return outputs.find((o) => o.x === 0 && o.y === 0) ?? outputs[0];
}

function waitForCapture(
  compositor: Compositor,
  id: string,
  timeoutMs = CAPTURE_WAIT_MS,
): Promise<CompositorCapture> {
  const find = () => compositor.state().captures?.find((c) => c.id === id);
  const immediate = find();
  if (immediate) return Promise.resolve(immediate);
  return new Promise<CompositorCapture>((resolve, reject) => {
    const timer = setTimeout(() => {
      unsub();
      reject(new Error('Timed out starting color meter capture'));
    }, timeoutMs);
    const unsub = compositor.subscribe(() => {
      const found = find();
      if (found) {
        clearTimeout(timer);
        unsub();
        resolve(found);
      }
    });
  });
}

function pointerPhysical(
  compositor: Compositor,
  cap: ActiveCapture,
): readonly [number, number] | null {
  const pos = compositor.pointerPosition?.();
  if (!pos) return null;
  const x = Math.max(0, Math.min(cap.width - 1, Math.round((pos[0] - cap.originX) * cap.scaleX)));
  const y = Math.max(0, Math.min(cap.height - 1, Math.round((pos[1] - cap.originY) * cap.scaleY)));
  return [x, y];
}

function cropPatch(
  cap: ActiveCapture,
  x: number,
  y: number,
  width: number,
  height: number,
  drmGuard?: DrmContentGuard,
): Uint8Array {
  const rgba = new Uint8Array(width * height * 4);
  const raw = cap.latest;
  if (!raw) return rgba;
  const isBgra = cap.isBgra;
  const stride = cap.width;
  const maxH = cap.height;
  for (let row = 0; row < height; row += 1) {
    const sy = y + row;
    if (sy < 0 || sy >= maxH) continue;
    for (let col = 0; col < width; col += 1) {
      const sx = x + col;
      if (sx < 0 || sx >= stride) continue;
      const srcOff = (sy * stride + sx) * 4;
      const dstOff = (row * width + col) * 4;
      rgba[dstOff] = raw[srcOff + (isBgra ? 2 : 0)] ?? 0;
      rgba[dstOff + 1] = raw[srcOff + 1] ?? 0;
      rgba[dstOff + 2] = raw[srcOff + (isBgra ? 0 : 2)] ?? 0;
      rgba[dstOff + 3] = 255;
    }
  }
  const protectedRects = drmGuard?.protectedRects() ?? [];
  if (protectedRects.length > 0) {
    const logicalX = cap.originX + x / cap.scaleX;
    const logicalY = cap.originY + y / cap.scaleY;
    redactRgbaForDrm(rgba, width, height, logicalX, logicalY, cap.scaleX, protectedRects, cap.scaleY);
  }
  return rgba;
}

/**
 * Shell-side DRM screen sampling service for Digital Color Meter.
 * Keeps a single reusable raw DRM frame stream while active and auto-stops when idle.
 */
export function openScreenMeter({
  ipc,
  compositor,
  drmGuard,
  report,
}: ScreenMeterOptions): { readonly stop: () => void } {
  let active: ActiveCapture | null = null;
  let starting: Promise<ActiveCapture | null> | null = null;
  let idleTimer: ReturnType<typeof setTimeout> | undefined;
  const clients = new Set<string>();

  const stopCapture = (): void => {
    clearTimeout(idleTimer);
    idleTimer = undefined;
    if (active) {
      active.socket?.destroy();
      active = null;
      compositor.stopCapture?.(CAPTURE_ID);
    }
  };

  const bumpIdle = (): void => {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      clients.clear();
      stopCapture();
    }, IDLE_STOP_MS);
  };

  const ensureCapture = async (): Promise<ActiveCapture | null> => {
    if (
      compositor.state().backend !== 'drm' ||
      !compositor.startCapture ||
      !compositor.stopCapture
    ) {
      return null;
    }
    const output = pickOutput(compositor, compositor.pointerPosition?.() ?? null);
    if (!output) return null;
    if (active && active.outputName === output.name) {
      active.originX = output.x;
      active.originY = output.y;
      return active;
    }
    if (active) stopCapture();
    if (starting) return starting;
    starting = (async () => {
      try {
        compositor.startCapture?.({ id: CAPTURE_ID, output: output.name, fps: 20, pointer: false });
        const stream = await waitForCapture(compositor, CAPTURE_ID);
        const frameBytes = stream.width * stream.height * 4;
        const scaleX = output.width > 0 ? stream.width / output.width : Math.max(1, output.scale);
        const scaleY = output.height > 0 ? stream.height / output.height : scaleX;
        const cap: ActiveCapture = {
          outputName: output.name,
          width: stream.width,
          height: stream.height,
          scaleX,
          scaleY,
          originX: output.x,
          originY: output.y,
          isBgra: stream.pixelFormat.toLowerCase() === 'bgra',
          latest: null,
          socket: null,
        };
        let working: Buffer<ArrayBufferLike> = Buffer.allocUnsafe(frameBytes);
        let filled = 0;
        const sock = createConnection(stream.socket);
        cap.socket = sock;
        sock.on('data', (chunk: Buffer) => {
          let offset = 0;
          while (offset < chunk.length) {
            const take = Math.min(frameBytes - filled, chunk.length - offset);
            chunk.copy(working, filled, offset, offset + take);
            filled += take;
            offset += take;
            if (filled >= frameBytes) {
              const prev = cap.latest;
              cap.latest = working;
              working = prev ?? Buffer.allocUnsafe(frameBytes);
              filled = 0;
            }
          }
        });
        sock.on('error', (err) => {
          if (active === cap) {
            report(`screen-meter socket: ${String(err)}`);
            stopCapture();
          }
        });
        sock.on('close', () => {
          if (active === cap) {
            active = null;
            compositor.stopCapture?.(CAPTURE_ID);
          }
        });
        active = cap;
        // Wait briefly for the first frame so initial queries return real pixels.
        const deadline = Date.now() + 500;
        while (active === cap && cap.latest === null && Date.now() < deadline) {
          await new Promise((r) => setTimeout(r, 15));
        }
        return active;
      } catch (err) {
        report(`screen-meter start: ${String(err)}`);
        compositor.stopCapture?.(CAPTURE_ID);
        return null;
      } finally {
        starting = null;
      }
    })();
    return starting;
  };

  const reply = (to: string, payload: Record<string, unknown>): void => {
    void ipc.send(to, SCREEN_METER_TOPIC, payload as never).catch(() => undefined);
  };

  const unsub = ipc.on(SCREEN_METER_TOPIC, ({ from, data }) => {
    const req = fields(data);
    const kind = typeof req.type === 'string' ? req.type : '';
    const call = typeof req.call === 'number' ? req.call : 0;

    if (kind === 'stop') {
      clients.delete(from);
      if (clients.size === 0) stopCapture();
      return;
    }

    if (kind === 'pointer') {
      clients.add(from);
      bumpIdle();
      const cap = active;
      const ptr = cap ? pointerPhysical(compositor, cap) : null;
      reply(from, {
        call,
        ok: Boolean(cap),
        ...(ptr ? { pointerX: ptr[0], pointerY: ptr[1] } : {}),
        ...(cap ? { width: cap.width, height: cap.height, scale: cap.scaleX } : {}),
      });
      return;
    }

    if (kind === 'start') {
      clients.add(from);
      bumpIdle();
      void ensureCapture().then((cap) => {
        if (!cap) {
          reply(from, { call, ok: false });
          return;
        }
        const ptr = pointerPhysical(compositor, cap);
        reply(from, {
          call,
          ok: true,
          width: cap.width,
          height: cap.height,
          scale: cap.scaleX,
          ...(ptr ? { pointerX: ptr[0], pointerY: ptr[1] } : {}),
        });
      });
      return;
    }

    if (kind === 'sample') {
      clients.add(from);
      bumpIdle();
      const x = typeof req.x === 'number' && Number.isFinite(req.x) ? Math.round(req.x) : 0;
      const y = typeof req.y === 'number' && Number.isFinite(req.y) ? Math.round(req.y) : 0;
      const w = Math.max(
        1,
        Math.min(MAX_PATCH, typeof req.width === 'number' ? Math.round(req.width) : 1),
      );
      const h = Math.max(
        1,
        Math.min(MAX_PATCH, typeof req.height === 'number' ? Math.round(req.height) : 1),
      );
      void ensureCapture().then((cap) => {
        if (!cap || !cap.latest) {
          reply(from, { call, ok: false });
          return;
        }
        const rgba = cropPatch(cap, x, y, w, h, drmGuard);
        const ptr = pointerPhysical(compositor, cap);
        reply(from, {
          call,
          ok: true,
          width: cap.width,
          height: cap.height,
          scale: cap.scaleX,
          patchW: w,
          patchH: h,
          rgbaBase64: Buffer.from(rgba.buffer, rgba.byteOffset, rgba.byteLength).toString('base64'),
          ...(ptr ? { pointerX: ptr[0], pointerY: ptr[1] } : {}),
        });
      });
    }
  });

  return {
    stop: () => {
      unsub();
      clients.clear();
      stopCapture();
    },
  };
}
