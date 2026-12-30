/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { encodePngRgba } from '@kgx/icons/node';
import { cache, variants } from '../src/apps/variants.js';

const source = process.argv[2];
if (!source) throw new Error('Pass the directory containing the exported manifest.json');
interface Asset {
  bundleId: string;
  file: string;
  sourceKind: string;
}
interface Manifest {
  applications: Record<
    string,
    { authored: boolean; variants: Record<string, Record<string, Asset>> }
  >;
}
const { applications }: Manifest = JSON.parse(
  await readFile(join(source, 'manifest.json'), 'utf8'),
);
const place = cache();
if (!place) throw new Error('There is no place for the icons.');
await mkdir(place, { recursive: true });
let count = 0;
for (const bundle of Object.keys(variants)) {
  const entry = applications[bundle];
  if (entry?.authored !== true) continue;
  for (const appearance of ['clear', 'tinted']) {
    const tinted = appearance === 'tinted';
    const name = tinted ? 'tinted-808080' : 'clear';
    for (const variation of ['light', 'dark']) {
      const asset = entry.variants[name]?.[variation];
      const file = `${name}-${variation}/${bundle.toLowerCase()}-${name}-${variation}-overlay.png`;
      if (asset?.bundleId !== bundle || asset.file !== file) continue;
      if (
        tinted
          ? asset.sourceKind !== 'CoreUI.IconImageStack/ISAppearanceTintable'
          : !['CoreUI.IconImageStack', 'CoreUI.IconImageStack/NSAppearanceNameDarkAqua'].includes(
              asset.sourceKind,
            )
      )
        continue;
      const png = await readFile(join(source, file));
      if (
        png.length > 4 * 1024 * 1024 ||
        !png.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) ||
        png.readUInt32BE(16) !== 512 ||
        png.readUInt32BE(20) !== 512
      )
        throw new Error(`Unexpected PNG for ${bundle}`);
      const image = await loadImage(png);
      const size = 192;
      const ctx = createCanvas(size, size).getContext('2d');
      ctx.drawImage(image, 0, 0, size, size);
      const pixels = ctx.getImageData(0, 0, size, size).data;
      if (!pixels.some((channel, i) => i % 4 === 3 && channel > 0)) {
        console.warn(`No foreground in ${file}. Using the generated icon.`);
        continue;
      }
      if (tinted) {
        // Dark `tinted-808080` exports are multiplied by #808080 (128/255); restore full highlight
        // range while preserving separate highlight and shadow coverage for live accent tinting.
        const gain = variation === 'dark' ? 255 / 128 : 1;
        for (let i = 0; i < pixels.length; i += 4) {
          const a = (pixels[i + 3] ?? 0) / 255;
          const grey = pixels[i] ?? 0;
          const highlight = Math.min(255, Math.round(grey * gain * a));
          pixels[i] = pixels[i + 2] = highlight;
          pixels[i + 1] = 255 - ((255 - grey) * a) / 0.3;
          pixels[i + 3] = 255;
        }
      }
      await writeFile(
        new URL(`${bundle}.${appearance}.${variation}.png`, place),
        encodePngRgba(pixels, size, size),
      );
      count++;
    }
  }
}
console.log(`Imported ${count} local overlays`);
