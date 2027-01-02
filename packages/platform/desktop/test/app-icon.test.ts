/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { encodeNetWmIcon, selectPlatformIconPath } from '../src/app-icon.js';

describe('platform native app icon helpers', () => {
  it('picks .icns on macOS, .ico on Windows, and .png on Linux', () => {
    const paths = {
      macos: '/app/assets/yuzu.icns',
      windows: 'C:\\app\\assets\\yuzu.ico',
      linux: '/app/assets/yuzu.png',
    };
    expect(selectPlatformIconPath(paths, 'darwin')).toBe('/app/assets/yuzu.icns');
    expect(selectPlatformIconPath(paths, 'win32')).toBe('C:\\app\\assets\\yuzu.ico');
    expect(selectPlatformIconPath(paths, 'linux')).toBe('/app/assets/yuzu.png');
  });

  it('encodes RGBA pixels into EWMH _NET_WM_ICON ARGB32 format', () => {
    // 2x1 image: opaque red (255,0,0,255) and semi-transparent blue (0,16,255,128)
    const rgba = new Uint8Array([255, 0, 0, 255, 0, 16, 255, 128]);
    const encoded = encodeNetWmIcon({ width: 2, height: 1, data: rgba });
    expect(encoded).toEqual([2, 1, 0xffff0000, 0x800010ff]);
  });

  it('rejects invalid dimensions or truncated pixel buffers', () => {
    expect(() => encodeNetWmIcon({ width: 0, height: 16, data: new Uint8Array(0) })).toThrow();
    expect(() => encodeNetWmIcon({ width: 4, height: 4, data: new Uint8Array(12) })).toThrow();
  });
});
