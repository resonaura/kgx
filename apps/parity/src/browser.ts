/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** The page of one renderer, and what the runner reads from it. */

import { createServer, type Server } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { chromium, type Browser, type Page } from 'playwright-core';
import type { PageApi, Scene, Shown } from './types.ts';

const TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.wasm': 'application/wasm',
};

/** Serves the built page to this machine only. */
export async function serve(directory: string): Promise<{ server: Server; url: string }> {
  const server = createServer(async (request, response) => {
    const path = normalize(new URL(request.url ?? '/', 'http://x').pathname);
    const file = join(directory, path === '/' ? 'index.html' : path);
    try {
      const body = await readFile(file);
      const type = TYPES[extname(file)] ?? 'application/octet-stream';
      response.writeHead(200, { 'content-type': type }).end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise<void>((resolve) => void server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('No port to serve on');
  return { server, url: `http://127.0.0.1:${address.port}/` };
}

/** `CHROME_PATH`, or the Chrome or Chromium that Playwright finds on this machine. */
export const launch = (): Promise<Browser> => {
  const executablePath = process.env.CHROME_PATH;
  return chromium.launch({
    ...(executablePath ? { executablePath } : { channel: 'chrome' }),
    args: ['--font-render-hinting=none', '--force-color-profile=srgb'],
  });
};

/** Specimens that show a layer over the page once their button is pressed. */
const LAYER = /Modal|Dialog|Drawer|Sheet|Popover|Dropdown|Command|Toast|Menu|Cover|Tip/;

const NOON = new Date('2026-06-15T12:00:00Z');

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Capture {
  readonly shown: Shown;
  readonly image: string;
  readonly semantics: string;
}

declare const kgxParity: PageApi;

/** A page with a clock that stands still, so two renderers show the same moment. */
export class ParityPage {
  private readonly page: Page;
  private readonly url: string;

  private constructor(page: Page, url: string) {
    this.page = page;
    this.url = url;
  }

  static async open(browser: Browser, url: string): Promise<ParityPage> {
    const context = await browser.newContext({
      viewport: { width: 1000, height: 900 },
      deviceScaleFactor: 2,
      reducedMotion: 'reduce',
      timezoneId: 'UTC',
      locale: 'en-US',
    });
    // Glass that bends light needs a filter that only some browsers have, and no phone's views.
    // Both sides show the glass of the others: blur, tint and rim.
    await context.addInitScript(() => {
      const supports = CSS.supports.bind(CSS) as (...query: string[]) => boolean;
      CSS.supports = (...query: string[]) =>
        !query.some((part) => part.startsWith('url(')) && supports(...query);
    });
    const page = await context.newPage();
    const parity = new ParityPage(page, url);
    page.on('pageerror', (error) => (parity.failure ??= error));
    await parity.reload();
    return parity;
  }

  async reload(): Promise<void> {
    await this.page.clock.install({ time: NOON });
    await this.page.goto(this.url);
    await this.page.waitForFunction(() => 'kgxParity' in globalThis);
  }

  list(): Promise<string[]> {
    return this.page.evaluate(() => kgxParity.list());
  }

  async show(scene: Scene): Promise<void> {
    this.failure = undefined;
    // Where the last press was, the pointer would light up whatever comes there now.
    await this.page.mouse.move(0, 899);
    // A specimen with a clock shows the same time on both sides, however long the last ones took.
    await this.page.clock.setSystemTime(NOON);
    await this.page.setViewportSize({ width: Math.max(scene.width, 320), height: 900 });
    await this.page.evaluate((next) => kgxParity.show(next), scene);
    await this.settle();
  }

  private async settle(): Promise<void> {
    // Effects, measurements and entrances run on the page's own clock.
    await this.page.clock.runFor(700);
    // Pictures and fonts load in real time, whatever the page's clock says.
    await this.page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].map((image) => image.decode().catch(() => undefined)));
    });
    await this.page.clock.runFor(700);
  }

  private failure: Error | undefined;

  /**
   * Where the first button is that opens a menu, a dialog or a list. A specimen that is about a
   * layer over the page has one as its first button, whether it says so or not.
   */
  async findOpener(id: string): Promise<Point | undefined> {
    const says = this.page.locator('#stage [aria-haspopup]:not([aria-haspopup="false"])');
    const candidates = LAYER.test(id) ? says.or(this.page.locator('#stage button')) : says;
    const opener = candidates.filter({ visible: true }).first();
    if ((await opener.count()) === 0) return undefined;
    const box = await opener.boundingBox();
    return box ? { x: box.x + box.width / 2, y: box.y + box.height / 2 } : undefined;
  }

  /** Presses like a finger at this place. */
  async press({ x, y }: Point): Promise<void> {
    await this.page.mouse.move(x, y);
    await this.page.mouse.down();
    await this.page.clock.runFor(60);
    await this.page.mouse.up();
    // A finger that has left does not stay over the button as a mouse would.
    await this.page.mouse.move(0, 899);
    await this.settle();
  }

  async capture(whole: boolean): Promise<Capture> {
    // A specimen that threw leaves an empty page, and its picture would be waited for in vain.
    if (this.failure) throw this.failure;
    const target = whole ? this.page : this.page.locator('#stage');
    const image = await target.screenshot({ animations: 'disabled', caret: 'hide' });
    return {
      shown: await this.page.evaluate(() => kgxParity.measure()),
      image: image.toString('base64'),
      semantics: await this.page.locator('body').ariaSnapshot(),
    };
  }
}
