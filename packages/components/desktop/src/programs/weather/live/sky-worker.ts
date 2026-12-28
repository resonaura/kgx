/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { SkyRenderer } from '../sky.js';
import type { WeatherSceneKind } from '../types.js';

export interface SkyWorkerRequest {
  readonly width: number;
  readonly height: number;
  readonly dt: number;
  readonly scene: WeatherSceneKind;
  readonly elapsedSec: number;
  readonly windSpeed: number;
  readonly locationId?: string;
  readonly reducedMotion: boolean;
  readonly buffer?: ArrayBuffer;
}

export interface SkyWorkerResponse {
  readonly width: number;
  readonly height: number;
  readonly buffer: ArrayBuffer;
}

const sky = new SkyRenderer();

function postWorkerFrame(message: SkyWorkerResponse, transfer: Transferable[]): void {
  const send = Reflect.get(globalThis, 'postMessage');
  if (typeof send === 'function') {
    Reflect.apply(send, globalThis, [message, transfer]);
  }
}

globalThis.addEventListener('message', (event: Event): void => {
  if (!('data' in event)) return;
  const { width, height, dt, scene, elapsedSec, windSpeed, locationId, reducedMotion, buffer } = (
    event as MessageEvent<SkyWorkerRequest>
  ).data;
  const w = Math.max(16, Math.round(width));
  const h = Math.max(16, Math.round(height));
  const byteLen = w * h * 4;
  const pixels =
    buffer && buffer.byteLength === byteLen
      ? new Uint8ClampedArray(buffer)
      : new Uint8ClampedArray(byteLen);
  if (!reducedMotion) sky.step(dt, w, h, scene, windSpeed, locationId);
  sky.draw(null, w, h, scene, reducedMotion ? 1.5 : elapsedSec, windSpeed, true, pixels);
  postWorkerFrame({ width: w, height: h, buffer: pixels.buffer }, [pixels.buffer]);
});
