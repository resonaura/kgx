/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/**
 * Draws the emoji of the picker as large pictures for avatars, from the same vector sources as
 * `YuzuColorEmoji.ttf` (run `build-emoji-font.mjs` first: it fetches them into `.cache`).
 * The glyphs of the font are 64 pixels wide, which is right for text and too small for a face.
 *
 * Each emoji becomes `<codepoints>.webp`, in its colours, and two of glass with light along the
 * edges: `<codepoints>-clear.webp` is white, its dim parts clear and its bright ones frosted, and
 * `<codepoints>-smoke.webp` is dark, for a bright ground, with its bright parts clear.
 */

import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  applySkinTone,
  EMOJI_ITEMS,
  SKIN_TONES,
} from '../../packages/components/ui/src/primitives/emoji/data.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const { createCanvas, loadImage } = createRequire(resolve(ROOT, 'apps/yuzuos/package.json'))(
  '@napi-rs/canvas',
) as typeof import('@napi-rs/canvas');
const SOURCES = [
  '.cache/fonts/emoji-src/fluent/package/assets',
  '.cache/fonts/emoji-src/twemoji/package',
].map((path) => resolve(ROOT, path));
const TARGETS = ['apps/studio/public/emoji', 'apps/yuzuos/share/yuzuos/emoji'].map((path) =>
  resolve(ROOT, path),
);

const SIZE = 288;
/** What stays free around the emoji, for the shade under the glass. */
const MARGIN = 12;
const WORK = 512;
const EDGE = 3;

const NOTICE = `# Emoji pictures

Drawn by \`tooling/fonts/build-emoji-art.ts\` from the vector sources of \`YuzuColorEmoji.ttf\`. The
\`-clear\` and \`-smoke\` pictures are changed: their colours are replaced by white or dark glass.

- **Microsoft Fluent Emoji (Modern)** (\`@lobehub/fluent-emoji-modern\`) — MIT License, Copyright (c) Microsoft Corporation.
- **Twemoji** (\`@twemoji/svg\`), for flags and what Fluent Emoji does not have — graphics under [CC-BY 4.0](https://creativecommons.org/licenses/by/4.0/), Copyright 2020 Twitter, Inc. and other contributors.
`;

type Drawing = ReturnType<typeof createCanvas>;

/** The name of the file of an emoji: its code points, without the variation selectors. */
const nameOf = (text: string): string =>
  Array.from(text, (char) => (char.codePointAt(0) ?? 0).toString(16))
    .filter((code) => code !== 'fe0f')
    .join('-');

async function readSources(): Promise<ReadonlyMap<string, string>> {
  const found = new Map<string, string>();
  for (const dir of SOURCES)
    for (const file of await readdir(dir)) {
      const code = /^([0-9a-f]+(?:-[0-9a-f]+)*)\.?svg$/i.exec(file)?.[1]?.toLowerCase();
      if (!code) continue;
      const key = code
        .split('-')
        .filter((part) => part !== 'fe0f')
        .join('-');
      if (!found.has(key)) found.set(key, join(dir, file));
    }
  return found;
}

/** The emoji with its ink, and not its box, in the middle. */
async function draw(path: string): Promise<Drawing> {
  const picture = await loadImage(await readFile(path));
  const work = createCanvas(WORK, WORK);
  const pen = work.getContext('2d');
  const fit = WORK / Math.max(picture.width, picture.height);
  pen.drawImage(picture, 0, 0, picture.width * fit, picture.height * fit);
  const { data } = pen.getImageData(0, 0, WORK, WORK);
  let [left, top, right, bottom] = [WORK, WORK, 0, 0];
  for (let y = 0; y < WORK; y++)
    for (let x = 0; x < WORK; x++) {
      if ((data[(y * WORK + x) * 4 + 3] ?? 0) < 24) continue;
      left = Math.min(left, x);
      right = Math.max(right, x + 1);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y + 1);
    }
  const width = right - left;
  const height = bottom - top;
  if (width <= 0 || height <= 0) throw new Error(`Nothing is drawn in ${path}`);
  const scale = (SIZE - 2 * MARGIN) / Math.max(width, height);
  const out = createCanvas(SIZE, SIZE);
  const ctx = out.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(
    work,
    left,
    top,
    width,
    height,
    (SIZE - width * scale) / 2,
    (SIZE - height * scale) / 2,
    width * scale,
    height * scale,
  );
  return out;
}

/** The shape of the emoji, without what lies in it `dx, dy` away: an edge that faces there. */
function edgeOf(shape: Drawing, dx: number, dy: number): Drawing {
  const edge = createCanvas(SIZE, SIZE);
  const ctx = edge.getContext('2d');
  ctx.drawImage(shape, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.globalCompositeOperation = 'destination-out';
  ctx.drawImage(shape, dx, dy);
  return edge;
}

function glass(emoji: Drawing, smoke: boolean): Drawing {
  const body = createCanvas(SIZE, SIZE);
  const pen = body.getContext('2d');
  pen.drawImage(emoji, 0, 0);
  const image = pen.getImageData(0, 0, SIZE, SIZE);
  const { data } = image;
  const lightAt = (i: number): number =>
    (0.2126 * (data[i] ?? 0) + 0.7152 * (data[i + 1] ?? 0) + 0.0722 * (data[i + 2] ?? 0)) / 255;
  const levels: number[] = [];
  for (let i = 0; i < data.length; i += 4) if ((data[i + 3] ?? 0) > 200) levels.push(lightAt(i));
  levels.sort((a, b) => a - b);
  const low = levels[Math.floor(levels.length * 0.04)] ?? 0;
  const high = levels[Math.floor(levels.length * 0.96)] ?? 1;
  // An emoji of one colour stays an even sheet: its faint shading is not blown up to full range.
  const span = Math.max(0.32, high - low);
  const from = high - span;
  for (let i = 0; i < data.length; i += 4) {
    const level = Math.max(0, Math.min(1, (lightAt(i) - from) / span));
    const cover = smoke ? 0.16 + 0.68 * (1 - level) : 0.14 + 0.78 * level;
    data[i + 3] = Math.round((data[i + 3] ?? 0) * cover);
    data[i] = data[i + 1] = data[i + 2] = smoke ? 18 : 255;
  }
  pen.putImageData(image, 0, 0);

  const out = createCanvas(SIZE, SIZE);
  const ctx = out.getContext('2d');
  // The shade falls beside the glass and not through it.
  ctx.save();
  ctx.shadowColor = `rgba(0,0,0,${smoke ? 0.16 : 0.3})`;
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 4;
  ctx.drawImage(emoji, 0, 0);
  ctx.restore();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.drawImage(emoji, 0, 0);
  ctx.globalCompositeOperation = 'source-over';
  ctx.drawImage(body, 0, 0);
  // Edges that face up catch the light, and those that face down give a part of it back.
  for (const [dx, dy, alpha] of [
    [EDGE * 0.5, EDGE, smoke ? 0.7 : 0.95],
    [-EDGE * 0.5, -EDGE, smoke ? 0.4 : 0.6],
  ] as const) {
    ctx.globalAlpha = alpha;
    ctx.drawImage(edgeOf(emoji, dx, dy), 0, 0);
  }
  return out;
}

async function main(): Promise<void> {
  const sources = await readSources();
  const wanted = new Map<string, string>();
  for (const item of EMOJI_ITEMS)
    for (const { id } of SKIN_TONES) {
      const text = applySkinTone(item, id);
      wanted.set(nameOf(text), text);
    }
  for (const target of TARGETS) {
    await rm(target, { recursive: true, force: true });
    await mkdir(target, { recursive: true });
    await writeFile(join(target, 'THIRD_PARTY_NOTICES.md'), NOTICE);
  }
  const missing: string[] = [];
  let bytes = 0;
  for (const [name, text] of wanted) {
    const path = sources.get(name);
    if (!path) {
      missing.push(text);
      continue;
    }
    const emoji = await draw(path);
    for (const [file, picture] of [
      [`${name}.webp`, emoji],
      [`${name}-clear.webp`, glass(emoji, false)],
      [`${name}-smoke.webp`, glass(emoji, true)],
    ] as const) {
      const data = await picture.encode('webp', 88);
      bytes += data.length;
      for (const target of TARGETS) await writeFile(join(target, file), data);
    }
  }
  console.log(`${wanted.size - missing.length} emoji, ${(bytes / 1e6).toFixed(1)} MB`);
  if (missing.length > 0) console.log(`No source for: ${missing.join(' ')}`);
}

await main();
