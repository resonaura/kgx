/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { encodeClip, type CinemaClip } from './clips.js';
import { renderSamplePhotoPng, type SamplePhotoScene } from './png.js';
import { buildSamplePdf } from '../viewer/pdf/samples.js';

export interface SampleAsset {
  /** Relative path under the user's home directory, e.g. `Pictures/Kyoto Dusk.png`. */
  readonly path: string;
  readonly name: string;
  readonly folder: string;
  readonly daysAgo: number;
  readonly bytes: () => Uint8Array;
}

const photo = (
  folder: string,
  name: string,
  scene: SamplePhotoScene,
  daysAgo: number,
): SampleAsset => ({
  path: `${folder}/${name}`,
  name,
  folder,
  daysAgo,
  bytes: () => renderSamplePhotoPng(scene, 480, 320),
});

const clip = (folder: string, name: string, spec: CinemaClip, daysAgo: number): SampleAsset => ({
  path: `${folder}/${name}`,
  name,
  folder,
  daysAgo,
  bytes: () => encodeClip(spec),
});

const pdf = (
  folder: string,
  name: string,
  kind: 'field-guide' | 'design-review' | 'brochure',
  daysAgo: number,
): SampleAsset => ({
  path: `${folder}/${name}`,
  name,
  folder,
  daysAgo,
  bytes: () => buildSamplePdf(kind),
});

export const SAMPLE_MEDIA_SPECS: readonly SampleAsset[] = [
  photo('Pictures', 'Kyoto Dusk.png', 'kyoto-dusk', 1),
  photo('Pictures', 'Yuzu Coast.png', 'yuzu-coast', 2),
  photo('Pictures', 'Alpine Mist.png', 'alpine-mist', 4),
  photo('Pictures', 'Botanical Study.png', 'botanical-yuzu', 5),
  photo('Pictures/Holiday', 'Neon Rain.png', 'neon-rain', 8),
  photo('Pictures/Holiday', 'Golden Dunes.png', 'golden-dunes', 11),
  clip(
    'Videos',
    'Coastal Drift.mp4',
    { scene: 'coastal', title: 'Coastal Drift', duration: 14, width: 960, height: 540, fps: 30 },
    2,
  ),
  clip(
    'Videos',
    'Orbital Glass.webm',
    { scene: 'orbital', title: 'Orbital Glass', duration: 12, width: 960, height: 540, fps: 30 },
    3,
  ),
  clip(
    'Videos',
    'Rain on Window.mov',
    { scene: 'rain', title: 'Rain on Window', duration: 16, width: 960, height: 540, fps: 30 },
    6,
  ),
  pdf('Documents', 'Field Guide.pdf', 'field-guide', 1),
  pdf('Documents', 'Design Review 2026.pdf', 'design-review', 4),
  pdf('Documents', 'Studio Brochure.pdf', 'brochure', 7),
];

let cachedAssets: ReadonlyMap<string, Uint8Array> | undefined;

/** Lazily generates and caches all built-in sample photos, cinema clips, and multi-page PDFs once. */
export function sampleMediaBytes(): ReadonlyMap<string, Uint8Array> {
  if (!cachedAssets) {
    const map = new Map<string, Uint8Array>();
    for (const spec of SAMPLE_MEDIA_SPECS) {
      map.set(spec.path, spec.bytes());
    }
    cachedAssets = map;
  }
  return cachedAssets;
}
