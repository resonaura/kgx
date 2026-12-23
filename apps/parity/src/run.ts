/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/**
 * `pnpm parity`: draws every specimen of the Studio gallery with the browser renderer, with the
 * React Native one and with KGX's own engine, and compares pictures, text places, sizes and
 * accessibility trees.
 *
 *   --only <text>       specimens whose name contains the text
 *   --renderer <name>   `mobile` or `native`, and not both
 *   --width <pixels>    390 or 900, and not both
 *   --conditions        more contrast, the focus, a finger on a control, large type and writing
 *                       from right to left instead
 *   --part <1/4>        every fourth specimen from the first, for machines that share the work
 *   --merge <folder>    draws nothing and takes the reports of such parts as one run
 *   --pictures          keeps the pictures of every specimen, and not only of those that differ
 *   --record            writes what differs now to known.json, where each needs a reason by hand
 *
 * The run fails when a specimen that passed differs, when a known one gets worse, when a surface
 * has two outlines, and when a component of the library is on no picture. The native views are those of react-native-web, so
 * this says how KGX uses them and not how iOS or Android draw them. The engine is the one of a
 * desktop window, compiled to WebAssembly, with fonts of its own instead of the system's.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { launch, ParityPage, serve, type Capture, type Pointer } from './browser.ts';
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
import {
  CONDITIONS,
  type Condition,
  type Difference,
  type Known,
  type Renderer,
  type Result,
  type Scene,
} from './types.ts';

const app = resolve(import.meta.dirname, '..');
const out = resolve(app, '../../.cache/parity');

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
    conditions: { type: 'boolean', default: false },
    part: { type: 'string' },
    merge: { type: 'string' },
  },
});
const knownFile = resolve(app, options.conditions ? 'conditions.json' : 'known.json');
const renderers = (['mobile', 'native'] as const).filter(
  (name) => !options.renderer || options.renderer === name,
);
const sizes = SIZES.filter(({ width }) => !options.width || options.width === String(width));
const partial = Boolean(options.only || options.renderer || options.width || options.part);
const [part, parts] = (options.part ?? '1/1').split('/').map(Number);
if (!part || !parts || part > parts) throw new Error('--part is a number and a total, as in 2/4');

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

interface Pages {
  readonly dom: ParityPage;
  readonly others: readonly {
    readonly renderer: Exclude<Renderer, 'dom'>;
    readonly page: ParityPage;
  }[];
}
type Place = Pick<Scene, 'id' | 'width' | 'mode'>;

const results: Result[] = [];
const seen = new Set<string>();
const doubled = new Set<string>();

/** Compares one picture, and notes a renderer that could not draw it. */
async function check(
  scene: Omit<Result, 'difference' | 'error'>,
  page: ParityPage,
  draw: () => Promise<Difference>,
): Promise<boolean> {
  try {
    results.push({ ...scene, difference: await draw() });
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message.split('\n')[0] : String(error);
    results.push({ ...scene, error: message ?? 'failed' });
    await page.reload();
    return false;
  }
}

/** The scene as it is, and with its first menu or dialog open. */
async function runScene({ dom, others }: Pages, place: Place): Promise<void> {
  const { id } = place;
  await dom.show(place);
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
  const height = Math.max(900, Math.ceil(reference.rest.shown.height));
  for (const { renderer, page } of others)
    for (const state of ['rest', 'open'] as const) {
      const expected = reference[state];
      if (!expected) continue;
      const scene = { ...place, renderer, state };
      const drawn = await check(scene, page, async () => {
        // React Native has no attribute for this, so all are pressed at the reference's place.
        if (state === 'rest') await page.show({ ...place, height });
        else if (opener) await page.press(opener);
        return compare(
          expected,
          await page.capture(state === 'open'),
          sceneName(scene),
          renderer === 'native',
        );
      });
      if (!drawn) break;
    }
}

/** The scene for a person who needs or does something that the usual pictures do not show. */
async function runConditions(pages: Pages, place: Place): Promise<void> {
  for (const condition of CONDITIONS)
    if (condition === 'large') await runLarge(pages, place);
    else if (condition === 'rtl') await runMirrored(pages, place);
    else await runCondition(pages, place, condition);
}

async function runCondition(
  { dom, others }: Pages,
  place: Place,
  condition: Exclude<Condition, 'large' | 'rtl'>,
): Promise<void> {
  const scene = { ...place, condition };
  await dom.show(scene);
  const control = condition === 'pressed' ? await dom.findControl() : undefined;
  if (condition === 'pressed' && !control) return;
  if (condition === 'focus' && !(await dom.focusFirst())) return;
  // What a control looks like while it is pressed depends on what presses it.
  const pointer = (renderer: Renderer): Pointer => (renderer === 'native' ? 'mouse' : 'finger');
  const references = new Map<Pointer, Capture>();
  const reference = async (by: Pointer): Promise<Capture> => {
    const known = references.get(by);
    if (known) return known;
    if (references.size > 0 && control) await dom.show(scene);
    if (control) await dom.hold(control, by);
    const capture = await dom.capture(false);
    if (control) await dom.letGo(by);
    references.set(by, capture);
    return capture;
  };
  for (const { renderer, page } of others) {
    // The page does not know what the engine puts the focus on. Its own tests do.
    if (condition === 'focus' && renderer === 'native') continue;
    const by = control ? pointer(renderer) : 'finger';
    const expected = await reference(by);
    const height = Math.max(900, Math.ceil(expected.shown.height));
    const result = { ...place, renderer, state: condition };
    await check(result, page, async () => {
      await page.show({ ...scene, height });
      if (condition === 'focus') await page.focusFirst();
      if (control) await page.hold(control, by);
      const actual = await page.capture(false);
      if (control) await page.letGo(by);
      return compare(expected, actual, sceneName(result), renderer === 'native');
    });
  }
}

/** A person makes the text larger, on a phone or in a browser, and it has to fit. */
async function runLarge({ dom, others }: Pages, place: Place): Promise<void> {
  const mobile = others.filter(({ renderer }) => renderer === 'mobile');
  for (const { renderer, page } of [{ renderer: 'dom' as const, page: dom }, ...mobile]) {
    const result = { ...place, renderer, state: 'large' } as const;
    await check(result, page, async () => {
      await page.show(place);
      const usual = new Set((await page.capture(false)).shown.spilled);
      await page.show({ ...place, condition: 'large' });
      const { shown, image } = await page.capture(false);
      const spilled = shown.spilled.filter((text) => !usual.has(text));
      if (spilled.length > 0 || options.pictures) {
        const file = resolve(out, sceneName(result));
        writeFileSync(`${file}.actual.png`, Buffer.from(image, 'base64'));
        writeFileSync(`${file}.words.txt`, `${spilled.join('\n')}\n`);
      }
      return { pixels: 0, height: 0, text: 0, semantics: spilled.length };
    });
  }
}

/** Texts of a picture that are past its sides, and how often each text is on it. */
function placed({ shown }: Capture, width: number): Map<string, number> {
  const inside = shown.texts.filter(({ x, width: w }) => x >= -1 && x + w <= width + 1);
  const counts = new Map<string, number>();
  for (const { text } of inside) counts.set(text, (counts.get(text) ?? 0) + 1);
  return counts;
}

/**
 * From right to left. The browser is also held to itself: what is on the page one way is on it the
 * other way. KGX's own engine lays everything out from left to right and has no part in this.
 */
async function runMirrored({ dom, others }: Pages, place: Place): Promise<void> {
  const scene = { ...place, condition: 'rtl' } as const;
  const state = 'rtl' as const;
  await dom.show(place);
  const usual = placed(await dom.capture(false), place.width);
  await dom.show(scene);
  const expected = await dom.capture(false);
  await check({ ...place, renderer: 'dom', state }, dom, async () => {
    const now = placed(expected, place.width);
    const lost = [...usual].filter(([text, count]) => (now.get(text) ?? 0) < count);
    if (lost.length > 0) {
      const name = sceneName({ ...place, renderer: 'dom', state });
      writeFileSync(resolve(out, `${name}.actual.png`), Buffer.from(expected.image, 'base64'));
      writeFileSync(
        resolve(out, `${name}.words.txt`),
        `${lost.map(([text]) => text).join('\n')}\n`,
      );
    }
    return { pixels: 0, height: 0, text: 0, semantics: lost.length };
  });
  const mobile = others.find(({ renderer }) => renderer === 'mobile');
  if (!mobile) return;
  const result = { ...place, renderer: 'mobile', state } as const;
  await check(result, mobile.page, async () => {
    await mobile.page.show({ ...scene, height: Math.max(900, Math.ceil(expected.shown.height)) });
    return compare(expected, await mobile.page.capture(false), sceneName(result), false);
  });
}

async function draw(): Promise<void> {
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  execFileSync('pnpm', ['exec', 'vite', 'build', '--logLevel', 'error'], {
    cwd: app,
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  const { server, url } = await serve(resolve(out, 'site'));
  const browser = await launch();
  try {
    const dom = await ParityPage.open(browser, url, 'dom');
    const others = await Promise.all(
      renderers.map(async (renderer) => ({
        renderer,
        page: await ParityPage.open(browser, url, renderer),
      })),
    );
    const ids = (await dom.list())
      .filter((id) => !options.only || id.includes(options.only))
      .filter((_, index) => index % parts === part - 1);
    const pages = { dom, others };
    for (const id of ids)
      for (const size of sizes)
        if (options.conditions) await runConditions(pages, { id, ...size });
        else await runScene(pages, { id, ...size });
  } finally {
    await browser.close();
    server.close();
  }
}

/** Every `report.json` in the folder and below it, as `draw` of the parts left them. */
function merge(folder: string): void {
  const files = readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((file) =>
    file.endsWith('report.json'),
  );
  if (files.length === 0) throw new Error(`No report.json in ${folder}`);
  for (const file of files) {
    const read = JSON.parse(readFileSync(resolve(folder, file), 'utf8')) as { results: Result[] };
    results.push(...read.results);
  }
  mkdirSync(out, { recursive: true });
}

if (options.merge && !options.conditions)
  throw new Error('--merge is for --conditions: a report does not say which components were drawn');
if (options.merge) merge(resolve(options.merge));
else await draw();

const readKnown = (file: string): Record<string, Known> => {
  const path = resolve(app, file);
  return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as Record<string, Known>) : {};
};
const outcome = report(
  results,
  readKnown(knownFile),
  resolve(out, 'report.json'),
  options.conditions ? readKnown('known.json') : {},
);
if (options.record && !partial)
  writeFileSync(knownFile, `${JSON.stringify(outcome.next, null, 2)}\n`);
const whole = !partial && !options.conditions;
const missing = whole ? missingComponents(seen) : [];
if (whole) writeCoverage(seen, outcome.summary);
for (const line of outcome.lines) console.log(line);
for (const name of missing) console.log(`not drawn by any specimen: ${name}`);
for (const name of doubled) console.log(`two outlines on one surface: ${name}`);
if (!options.record && (outcome.failed || missing.length > 0 || doubled.size > 0))
  process.exitCode = 1;
