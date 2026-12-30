/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { join } from 'node:path';
import { provideNativeMaps } from '@kgx/maps/native';
import { createNativeWebGL2Context } from '@kgx/renderer-canvas/webgl';
import { createCanvas, loadImage } from '@napi-rs/canvas';

/** Lets a program show maps, with the files that the build put among its resources. */
export const provideMaps = (resources: string): void =>
  provideNativeMaps(join(resources, 'maps'), {
    createCanvas,
    loadImage,
    createNativeWebGL2Context,
  });
