/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { MapScreen } from '../library.js';

type Show = (width: number, height: number, pixels: Uint8Array) => void;

/**
 * Reads frames back from the graphics card without waiting for it: each is copied into a buffer
 * there, and taken when the card is done. A frame that comes meanwhile takes the place of one that
 * was not fetched yet, so nothing piles up.
 */
export function frameReader(gl: WebGL2RenderingContext, show: Show): MapScreen {
  const buffer = gl.createBuffer();
  let size = 0;
  let pixels = new Uint8Array(0);
  let waiting:
    { readonly sync: WebGLSync; readonly width: number; readonly height: number } | undefined;
  let again = false;
  let over = false;
  let look = 0;

  const start = (): void => {
    const { drawingBufferWidth: width, drawingBufferHeight: height } = gl;
    const need = width * height * 4;
    if (need === 0) return;
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
    if (need !== size) {
      gl.bufferData(gl.PIXEL_PACK_BUFFER, need, gl.STREAM_READ);
      size = need;
      pixels = new Uint8Array(need);
    }
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, 0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!sync) return;
    gl.flush();
    waiting = { sync, width, height };
    look = window.setTimeout(take, 1);
  };
  const take = (): void => {
    if (!waiting || over) return;
    const { sync, width, height } = waiting;
    if (gl.clientWaitSync(sync, 0, 0) === gl.TIMEOUT_EXPIRED) {
      look = window.setTimeout(take, 1);
      return;
    }
    gl.deleteSync(sync);
    waiting = undefined;
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, pixels);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    show(width, height, pixels);
    again = false;
  };
  return {
    show: () => {
      if (over) return;
      if (waiting) {
        gl.deleteSync(waiting.sync);
        window.clearTimeout(look);
        // The one before is taken at once if it is there: a map in motion must not stand still.
        if (again) {
          gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
          gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, pixels);
          gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
          show(waiting.width, waiting.height, pixels);
          again = false;
        } else again = true;
        waiting = undefined;
      }
      start();
    },
    end: () => {
      over = true;
      window.clearTimeout(look);
      gl.deleteBuffer(buffer);
    },
  };
}
