#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/**
 * Assembles `YuzuColorEmoji.ttf` from Microsoft Fluent Emoji Modern (`@lobehub/fluent-emoji-modern`,
 * MIT) with automatic Twemoji (`@twemoji/svg`, MIT/CC-BY-4.0) fallback for missing emoji such as
 * country flags and newer Unicode additions.
 *
 * Outputs `YuzuColorEmoji.ttf` into:
 *   - `apps/studio/public/fonts/YuzuColorEmoji.ttf`
 *   - `apps/yuzuos/assets/fonts/YuzuColorEmoji.ttf`
 */

import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const { createCanvas, loadImage } = createRequire(resolve(ROOT, 'apps/yuzuos/package.json'))(
  '@napi-rs/canvas',
);
const CACHE_SRC = resolve(ROOT, '.cache/fonts/emoji-src');
const FLUENT_DIR = join(CACHE_SRC, 'fluent');
const TWEMOJI_DIR = join(CACHE_SRC, 'twemoji');
const PNG_DIR = resolve(ROOT, '.cache/fonts/emoji-png-64');
const MANIFEST_PATH = resolve(ROOT, '.cache/fonts/emoji-build-manifest.json');
const PACK_SCRIPT = resolve(ROOT, 'tooling/fonts/pack-emoji-ttf.py');
const OUT_TTF = resolve(ROOT, '.cache/fonts/YuzuColorEmoji.ttf');
const TARGETS = [
  resolve(ROOT, 'apps/studio/public/fonts/YuzuColorEmoji.ttf'),
  resolve(ROOT, 'apps/yuzuos/assets/fonts/YuzuColorEmoji.ttf'),
];

const FLUENT_TGZ_URL =
  'https://registry.npmjs.org/@lobehub/fluent-emoji-modern/-/fluent-emoji-modern-1.0.0.tgz';
const TWEMOJI_TGZ_URL = 'https://registry.npmjs.org/@twemoji/svg/-/svg-15.0.0.tgz';

const PPEM = 64;
const CONCURRENCY = 8;

async function exists(path) {
  try {
    return (await stat(path)).size > 0;
  } catch {
    return false;
  }
}

async function ensureTarball(url, tgzPath, extractDir) {
  await mkdir(CACHE_SRC, { recursive: true });
  if (!(await exists(tgzPath))) {
    console.log(`Downloading ${url}...`);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    await writeFile(tgzPath, new Uint8Array(await res.arrayBuffer()));
  }
  if (!(await exists(join(extractDir, 'package/package.json')))) {
    await mkdir(extractDir, { recursive: true });
    execFileSync('tar', ['-xzf', tgzPath, '-C', extractDir]);
  }
}

/** Parses filenames like `1f600.svg` or `@lobehub` typo `1f446svg` into canonical hex codepoints. */
function parseSvgCodepoints(filename) {
  const match = /^([0-9a-f]+(?:-[0-9a-f]+)*)\.?svg$/i.exec(filename);
  if (!match) return null;
  const parts = match[1]
    .toLowerCase()
    .split('-')
    .map((hex) => parseInt(hex, 16))
    .filter((cp) => Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff);
  if (parts.length === 0) return null;
  return parts.map((cp) => cp.toString(16));
}

/** Normalized lookup key ignoring FE0F so Fluent & Twemoji deduplicate cleanly. */
function canonicalKey(cps) {
  const stripped = cps.filter((c) => c !== 'fe0f');
  return (stripped.length > 0 ? stripped : cps).join('-');
}

async function collectSvgs(dir, source) {
  const entries = await readdir(dir);
  const found = [];
  for (const name of entries) {
    const cps = parseSvgCodepoints(name);
    if (!cps) continue;
    found.push({
      source,
      codepoints: cps,
      key: canonicalKey(cps),
      path: join(dir, name),
    });
  }
  return found;
}

async function rasterizeOne(item, pngPath) {
  if (await exists(pngPath)) return true;
  try {
    const raw = await readFile(item.path);
    const img = await loadImage(raw);
    const canvas = createCanvas(PPEM, PPEM);
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, PPEM, PPEM);
    const pad = Math.round(PPEM * 0.04);
    const box = PPEM - pad * 2;
    const scale = Math.min(box / Math.max(1, img.width), box / Math.max(1, img.height));
    const w = img.width * scale;
    const h = img.height * scale;
    ctx.drawImage(img, (PPEM - w) / 2, (PPEM - h) / 2, w, h);
    await writeFile(pngPath, canvas.toBuffer('image/png'));
    return true;
  } catch {
    return false;
  }
}

async function runPool(items, fn) {
  let cursor = 0;
  let ok = 0;
  let failed = 0;
  async function worker() {
    while (cursor < items.length) {
      const idx = cursor++;
      const success = await fn(items[idx], idx);
      if (success) ok++;
      else failed++;
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
  return { ok, failed };
}

async function main() {
  await ensureTarball(FLUENT_TGZ_URL, join(CACHE_SRC, 'fluent-modern.tgz'), FLUENT_DIR);
  await ensureTarball(TWEMOJI_TGZ_URL, join(CACHE_SRC, 'twemoji.tgz'), TWEMOJI_DIR);

  const fluentList = await collectSvgs(join(FLUENT_DIR, 'package/assets'), 'fluent');
  const twemojiList = await collectSvgs(join(TWEMOJI_DIR, 'package'), 'twemoji');

  const merged = new Map();
  // Fluent Emoji Modern takes priority everywhere available.
  for (const item of fluentList) {
    if (!merged.has(item.key)) merged.set(item.key, item);
  }
  let fallbackCount = 0;
  for (const item of twemojiList) {
    if (!merged.has(item.key)) {
      merged.set(item.key, item);
      fallbackCount++;
    }
  }

  const allItems = [...merged.values()];
  console.log(
    `Merged emoji: ${fluentList.length} Fluent Modern + ${fallbackCount} Twemoji fallbacks = ${allItems.length} unique glyphs`,
  );

  await mkdir(PNG_DIR, { recursive: true });
  console.log(`Rasterizing ${allItems.length} SVGs to ${PPEM}x${PPEM} PNG...`);
  const glyphs = [];
  const { ok, failed } = await runPool(allItems, async (item) => {
    const pngName = `${item.codepoints.join('-')}.png`;
    const pngPath = join(PNG_DIR, pngName);
    const rendered = await rasterizeOne(item, pngPath);
    if (rendered) {
      glyphs.push({
        codepoints: item.codepoints,
        png: pngName,
        source: item.source,
      });
    }
    return rendered;
  });
  console.log(`Rasterized ${ok} glyphs (${failed} skipped).`);

  await writeFile(
    MANIFEST_PATH,
    JSON.stringify(
      {
        family: 'Yuzu Color Emoji',
        postScriptName: 'YuzuColorEmoji',
        ppem: PPEM,
        pngDir: PNG_DIR,
        glyphs,
      },
      null,
      2,
    ),
  );

  execFileSync('python3', [PACK_SCRIPT, MANIFEST_PATH, OUT_TTF], { stdio: 'inherit' });

  for (const target of TARGETS) {
    await mkdir(dirname(target), { recursive: true });
    await copyFile(OUT_TTF, target);
  }
  console.log(`Installed YuzuColorEmoji.ttf to ${TARGETS.length} targets.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
