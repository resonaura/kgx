/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { WEBGL2_CONSTANTS as GL } from './constants.js';
import type { NativeGlContext } from './types.js';

const SWIZZLE = 0x8e42;
const { RED, ALPHA } = GL;
// WebGL itself has no names for these.
const GREEN = 0x1904;
const BLUE = 0x1905;
/** Formats of WebGL that the Core profile has not, by the channels that shaders read them from. */
const CHANNELS = new Map<number, readonly number[]>([
  [GL.ALPHA, [0, 0, 0, RED]],
  [GL.LUMINANCE, [RED, RED, RED, 1]],
  [GL.LUMINANCE_ALPHA, [RED, RED, RED, GREEN]],
]);
const CUBE_FACES = 0x8515;

/** Tells a new texture which of its channels a shader finds under which name. */
export const channelsOf =
  (gl: Pick<NativeGlContext, 'texParameteri'>) =>
  (target: number, level: number, format: number): void => {
    if (level !== 0) return;
    const texture = target >= CUBE_FACES && target < CUBE_FACES + 6 ? GL.TEXTURE_CUBE_MAP : target;
    const channels = CHANNELS.get(format) ?? [RED, GREEN, BLUE, ALPHA];
    channels.forEach((channel, at) => gl.texParameteri(texture, SWIZZLE + at, channel));
  };
