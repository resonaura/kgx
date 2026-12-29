/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { phrase } from '../../../locale/phrase.js';
import { fact, group, type InfoItem, type InfoTable } from '../model.js';
import { call, flagAt, numberAt, part, textAt } from './ask.js';

/** What draws, as WebGL names it. The context is given back at once: there are only few. */
function drawing(): {
  readonly vendor?: string;
  readonly name?: string;
  readonly version?: string;
} {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2');
  if (!gl) return {};
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const of = (name: number): string => String(gl.getParameter(name) ?? '');
  const found = {
    vendor: of(info ? info.UNMASKED_VENDOR_WEBGL : gl.VENDOR),
    name: of(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER),
    version: of(gl.VERSION),
  };
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return found;
}

const media = (query: string): boolean => matchMedia(query).matches;
const gamut = (): string =>
  media('(color-gamut: rec2020)')
    ? 'Rec. 2020'
    : media('(color-gamut: p3)')
      ? 'Display P3'
      : 'sRGB';

export async function graphics(): Promise<InfoTable> {
  const { vendor, name, version } = drawing();
  const adapter = await call(part(navigator, 'gpu'), 'requestAdapter');
  const info = part(adapter, 'info');
  const limits = part(adapter, 'limits');
  // `ANGLE (Apple, ANGLE Metal Renderer: Apple M1, Unspecified Version)`
  const chip = /Renderer: ([^,)]+)/.exec(name ?? '')?.[1] ?? name;
  const card: InfoItem = {
    id: 'gpu',
    name: chip ?? phrase('Graphics'),
    facts: [
      ...fact('Chipset Model', chip),
      ...fact('Type', 'GPU'),
      ...fact('Vendor', vendor),
      ...fact('Driver', name),
      ...group('WebGL', fact('Version', version)),
      ...group('WebGPU', [
        ...fact('Supported', adapter !== undefined && adapter !== null),
        ...fact('Vendor', textAt(info, 'vendor')),
        ...fact('Architecture', textAt(info, 'architecture')),
        ...fact('Maximum Texture Size', numberAt(limits, 'maxTextureDimension2D')),
      ]),
    ],
  };
  const { width, height, colorDepth } = screen;
  const ratio = devicePixelRatio;
  const display: InfoItem = {
    id: 'display',
    name: phrase('Display'),
    depth: 1,
    facts: [
      ...fact('Resolution', `${Math.round(width * ratio)} × ${Math.round(height * ratio)}`),
      ...fact('UI Looks like', `${width} × ${height}`),
      ...fact('Scale', `${Number(ratio.toFixed(2))}×`),
      ...fact('Pixel Depth', `${colorDepth} bit`),
      ...fact('Color Profile', gamut()),
      ...fact('High Dynamic Range', media('(dynamic-range: high)')),
      ...fact('Rotation', `${numberAt(screen, 'orientation', 'angle') ?? 0}°`),
      ...fact('Several Displays', flagAt(screen, 'isExtended')),
    ],
  };
  return { items: [...(name ? [card] : []), display] };
}
