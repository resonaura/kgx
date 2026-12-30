/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { homedir } from 'node:os';
import { join } from 'node:path';
import {
  createCanvas,
  DOMMatrix,
  GlobalFonts,
  ImageData,
  loadImage,
  Path2D,
} from '@napi-rs/canvas';
import {
  installCanvasBackend,
  installKgxCanvasGlobals,
  type CanvasBackend,
} from '@kgx/renderer-canvas/portable';

/** Flat drawing only: no program draws with WebGL, and its bindings would come with the host. */
const FLAT: CanvasBackend = {
  createCanvas,
  ImageData,
  readImage: (bytes: Uint8Array) => loadImage(bytes),
  shapes: { DOMMatrix, Path2D },
  createWebGL2Context: () => {
    throw new Error('A program of YuzuOS has no WebGL.');
  },
};

/** Gives programs the canvas of the web, before they show one: small pictures are drawn aside. */
export function provideCanvas(): void {
  // It looks only where fonts are for everyone; those of the system are with the person.
  const data = process.env.XDG_DATA_HOME || join(homedir(), '.local/share');
  GlobalFonts.loadFontsFromDir(join(data, 'fonts/YuzuOS/System'));
  installCanvasBackend(FLAT);
  installKgxCanvasGlobals();
}
