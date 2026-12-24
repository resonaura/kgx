/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import { describe, expect, it } from 'vitest';
import { createNativeCanvas } from '../src/index.js';

// The Macs of the CI are virtual and have no accelerated OpenGL, so this also covers the other way.
describe.runIf(process.platform === 'darwin')('WebGL on the OpenGL of macOS', () => {
  it('draws with and without a graphics card', () => {
    const gl = createNativeCanvas(4, 4).getContext('webgl2', { antialias: false });
    if (!gl) throw new Error('No WebGL context');
    gl.clearColor(1, 0, 1, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const pixel = new Uint8Array(4);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    expect([...pixel]).toEqual([255, 0, 255, 255]);
    expect(gl.getError()).toBe(0);
  });
});
