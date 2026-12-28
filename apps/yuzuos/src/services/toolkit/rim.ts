/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { deflateSync } from 'node:zlib';
import { getGlassRimPreset, renderGlassRimNineSlice } from '@kgx/ir';

/** Exact `lights.tsx` traffic-light GlassRim parameters (`preset="pill" radiusPx={7} continuous={false} opacity={0.76}`). */
const TRAFFIC_LIGHT_RADIUS_PT = 7;
const TRAFFIC_LIGHT_RIM_OPACITY = 0.76;
const RIM_SCALE = 3;

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    c = CRC_TABLE[(c ^ bytes[i]!) & 0xff]! ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Buffer {
  const out = Buffer.allocUnsafe(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 4, 'ascii');
  out.set(data, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

function encodeRgbaPng(width: number, height: number, pixels: Uint8Array): Buffer {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.allocUnsafe(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.allocUnsafe((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0; // filter: None
    raw.set(pixels.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

const cache = new Map<boolean, Buffer>();

/**
 * Renders the exact analytical Liquid Glass rim (`@kgx/ir` `renderGlassRimNineSlice`) used by
 * native YuzuOS `<WindowControls />` as a crisp 3x HiDPI (`42×42px`) transparent PNG overlay.
 */
export function renderTrafficLightRimPng(dark: boolean): Buffer {
  const known = cache.get(dark);
  if (known) return known;
  const preset = getGlassRimPreset('pill');
  const raster = renderGlassRimNineSlice({
    radius: TRAFFIC_LIGHT_RADIUS_PT,
    scale: RIM_SCALE,
    isDark: dark,
    circular: true,
    refPlateDark: preset.refPlateDark,
    refPlateLight: preset.refPlateLight,
    strength: preset.strength,
  });
  const scaled = new Uint8Array(raster.pixels.length);
  for (let i = 0; i < raster.pixels.length; i += 4) {
    scaled[i] = raster.pixels[i]!;
    scaled[i + 1] = raster.pixels[i + 1]!;
    scaled[i + 2] = raster.pixels[i + 2]!;
    scaled[i + 3] = Math.round(raster.pixels[i + 3]! * TRAFFIC_LIGHT_RIM_OPACITY);
  }
  const png = encodeRgbaPng(raster.width, raster.height, scaled);
  cache.set(dark, png);
  return png;
}

/** CSS `url("data:image/png;base64,...")` for the exact native traffic-light `GlassRim` overlay. */
export function trafficLightRimDataUri(dark: boolean): string {
  return `url("data:image/png;base64,${renderTrafficLightRimPng(dark).toString('base64')}")`;
}
