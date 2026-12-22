/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/**
 * `pnpm parity`: draws every specimen of the Studio gallery with the browser renderer and with
 * the React Native one, and compares pictures, text places, sizes and accessibility trees.
 *
 *   --only <text>   specimens whose name contains the text
 *   --record        writes what differs now to known.json, where each needs a reason by hand
 *
 * The run fails when a specimen that passed differs, when a known one gets worse, and when a
 * component of the library is on no picture. The native views are those of react-native-web, so
 * this says how KGX uses them and not how iOS or Android draw them.
 */

import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { launch, ParityPage, serve, type Capture } from './browser.ts';
import { heightOffset, passes, semanticDifference, textOffset } from './compare.ts';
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
  options: { only: { type: 'string' }, record: { type: 'boolean', default: false } },
});

function compare(expected: Capture, actual: Capture, name: string): Difference {
  const { ratio, picture } = comparePixels(
    decodePng(Buffer.from(expected.image, 'base64')),
    decodePng(Buffer.from(actual.image, 'base64')),
  );
  const semantics = semanticDifference(expected.semantics, actual.semantics);
  const difference = {
    pixels: Math.round(ratio * 1e4) / 1e4,
    height: heightOffset(expected.shown, actual.shown),
    text: textOffset(expected.shown.texts, actual.shown.texts),
    semantics: semantics.length,
  };
  if (!passes(difference)) {
    writeFileSync(resolve(out, `${name}.expected.png`), Buffer.from(expected.image, 'base64'));
    writeFileSync(resolve(out, `${name}.actual.png`), Buffer.from(actual.image, 'base64'));
    writeFileSync(resolve(out, `${name}.diff.png`), encodePng(picture));
    writeFileSync(resolve(out, `${name}.semantics.txt`), `${semantics.join('\n')}\n`);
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
try {
  const dom = await ParityPage.open(browser, url);
  const mobile = await ParityPage.open(browser, url);
  const ids = (await dom.list()).filter((id) => !options.only || id.includes(options.only));
  for (const id of ids) {
    for (const size of SIZES) {
      for (const state of ['rest', 'open'] as const) {
        const scene = { id, ...size, state };
        try {
          if (state === 'rest') {
            await dom.show({ id, ...size, renderer: 'dom' });
            await mobile.show({ id, ...size, renderer: 'mobile' });
          } else {
            // React Native has no attribute for this, so both are pressed at the reference's place.
            const opener = await dom.findOpener(id);
            if (!opener) continue;
            await dom.press(opener);
            await mobile.press(opener);
          }
          const expected = await dom.capture(state === 'open');
          const actual = await mobile.capture(state === 'open');
          for (const name of [...expected.shown.components, ...actual.shown.components])
            seen.add(name);
          results.push({ ...scene, difference: compare(expected, actual, sceneName(scene)) });
        } catch (error) {
          const message = error instanceof Error ? error.message.split('\n')[0] : String(error);
          results.push({ ...scene, error: message ?? 'failed' });
          await Promise.all([dom.reload(), mobile.reload()]);
          break;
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
if (options.record && !options.only)
  writeFileSync(knownFile, `${JSON.stringify(outcome.next, null, 2)}\n`);
const missing = options.only ? [] : missingComponents(seen);
if (!options.only) writeCoverage(seen, outcome.summary);
for (const line of outcome.lines) console.log(line);
for (const name of missing) console.log(`not drawn by any specimen: ${name}`);
if (!options.record && (outcome.failed || missing.length > 0)) process.exitCode = 1;
