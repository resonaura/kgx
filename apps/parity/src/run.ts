/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/**
 * `pnpm parity`: draws every specimen of the Studio gallery with the browser renderer, with the
 * React Native one and with KGX's own engine, and compares pictures, text places, sizes and
 * accessibility trees.
 *
 *   --only <text>       specimens whose name contains the text
 *   --renderer <name>   `mobile` or `native`, and not both
 *   --width <pixels>    390 or 900, and not both
 *   --pictures          keeps the pictures of every specimen, and not only of those that differ
 *   --record            writes what differs now to known.json, where each needs a reason by hand
 *
 * The run fails when a specimen that passed differs, when a known one gets worse, when a surface
 * has two outlines, and when a component of the library is on no picture. The native views are those of react-native-web, so
 * this says how KGX uses them and not how iOS or Android draw them. The engine is the one of a
 * desktop window, compiled to WebAssembly, with fonts of its own instead of the system's.
 */

import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { launch, ParityPage, serve, type Capture } from './browser.ts';
import {
  compareTexts,
  ENGINE_LIMITS,
  heightOffset,
  LIMITS,
  passes,
  semanticDifference,
} from './compare.ts';
import { missingComponents, writeCoverage } from './coverage.ts';
import { comparePixels } from './pixels.ts';
import { decodePng, encodePng } from './png.ts';
import { report, sceneName } from './report.ts';
import type { Difference, Known, Result } from './types.ts';

const app = resolve(import.meta.dirname, '..');
const out = resolve(app, '../../.cache/parity');
const knownFile = resolve(app, 'known.json');

/** A phone and a wide window. One is dark and one is light, so both themes are drawn. */
const SIZES = [
  { width: 390, mode: 'dark' },
  { width: 900, mode: 'light' },
] as const;

const { values: options } = parseArgs({
  options: {
    only: { type: 'string' },
    renderer: { type: 'string' },
    width: { type: 'string' },
    record: { type: 'boolean', default: false },
    pictures: { type: 'boolean', default: false },
  },
});
const renderers = (['mobile', 'native'] as const).filter(
  (name) => !options.renderer || options.renderer === name,
);
const sizes = SIZES.filter(({ width }) => !options.width || options.width === String(width));
const partial = Boolean(options.only || options.renderer || options.width);

function compare(expected: Capture, actual: Capture, name: string, engine: boolean): Difference {
  const reference = Buffer.from((engine && expected.continuous) || expected.image, 'base64');
  const { ratio, picture } = comparePixels(
    decodePng(reference),
    decodePng(Buffer.from(actual.image, 'base64')),
  );
  const semantics =
    expected.semantics === undefined || actual.semantics === undefined
      ? []
      : semanticDifference(expected.semantics, actual.semantics);
  const texts = compareTexts(expected.shown.texts, actual.shown.texts, engine);
  const difference = {
    pixels: Math.round(ratio * 1e4) / 1e4,
    height: heightOffset(expected.shown, actual.shown),
    text: texts.offset,
    semantics: semantics.length,
  };
  if (options.pictures || !passes(difference, engine ? ENGINE_LIMITS : LIMITS)) {
    writeFileSync(resolve(out, `${name}.expected.png`), reference);
    writeFileSync(resolve(out, `${name}.actual.png`), Buffer.from(actual.image, 'base64'));
    writeFileSync(resolve(out, `${name}.diff.png`), encodePng(picture));
    writeFileSync(
      resolve(out, `${name}.words.txt`),
      `${[...texts.lines, ...semantics].join('\n')}\n`,
    );
  }
  return difference;
}

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
execFileSync('pnpm', ['exec', 'vite', 'build', '--logLevel', 'error'], {
  cwd: app,
  stdio: ['ignore', 'ignore', 'inherit'],
});

const { server, url } = await serve(resolve(out, 'site'));
const browser = await launch();
const results: Result[] = [];
const seen = new Set<string>();
const doubled = new Set<string>();
try {
  const dom = await ParityPage.open(browser, url, 'dom');
  const others = await Promise.all(
    renderers.map(async (renderer) => ({
      renderer,
      page: await ParityPage.open(browser, url, renderer),
    })),
  );
  const ids = (await dom.list()).filter((id) => !options.only || id.includes(options.only));
  for (const id of ids) {
    for (const size of sizes) {
      const broken = new Set<string>();
      await dom.show({ id, ...size });
      const reference = { rest: await dom.capture(false), open: undefined as Capture | undefined };
      const opener = await dom.findOpener(id);
      if (opener) {
        await dom.press(opener);
        reference.open = await dom.capture(true);
      }
      for (const capture of [reference.rest, reference.open]) {
        for (const name of capture?.shown.components ?? []) seen.add(name);
        for (const name of capture?.shown.doubled ?? []) doubled.add(`${id}: ${name}`);
      }
      for (const state of ['rest', 'open'] as const) {
        const expected = reference[state];
        if (!expected) continue;
        for (const { renderer, page } of others) {
          if (broken.has(renderer)) continue;
          const scene = { renderer, id, ...size, state };
          try {
            const height = Math.max(900, Math.ceil(reference.rest.shown.height));
            // React Native has no attribute for this, so all are pressed at the reference's place.
            if (state === 'rest') await page.show({ id, ...size, height });
            else if (opener) await page.press(opener);
            const actual = await page.capture(state === 'open');
            const difference = compare(expected, actual, sceneName(scene), renderer === 'native');
            results.push({ ...scene, difference });
          } catch (error) {
            const message = error instanceof Error ? error.message.split('\n')[0] : String(error);
            results.push({ ...scene, error: message ?? 'failed' });
            broken.add(renderer);
            await page.reload();
          }
        }
      }
    }
  }
} finally {
  await browser.close();
  server.close();
}

const known = JSON.parse(readFileSync(knownFile, 'utf8')) as Record<string, Known>;
const outcome = report(results, known, resolve(out, 'report.json'));
if (options.record && !partial)
  writeFileSync(knownFile, `${JSON.stringify(outcome.next, null, 2)}\n`);
const missing = partial ? [] : missingComponents(seen);
if (!partial) writeCoverage(seen, outcome.summary);
for (const line of outcome.lines) console.log(line);
for (const name of missing) console.log(`not drawn by any specimen: ${name}`);
for (const name of doubled) console.log(`two outlines on one surface: ${name}`);
if (!options.record && (outcome.failed || missing.length > 0 || doubled.size > 0))
  process.exitCode = 1;
