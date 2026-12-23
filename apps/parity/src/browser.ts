/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** The page of one renderer, and what the runner reads from it. */

import { createServer, type Server } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { chromium, type Browser, type CDPSession, type Page } from 'playwright-core';
import type { PageApi, Renderer, Scene, Shown } from './types.ts';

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

/** Pixels of the screen in one of the page, as on a phone and on a Mac. */
const SCALE = 2;

/** `CHROME_PATH`, or the Chrome or Chromium that Playwright finds on this machine. */
export const launch = (): Promise<Browser> => {
  const executablePath = process.env.CHROME_PATH;
  return chromium.launch({
    ...(executablePath ? { executablePath } : { channel: 'chrome' }),
    args: [
      '--font-render-hinting=none',
      '--force-color-profile=srgb',
      // Chrome on Linux colours the edges of letters on some layers and not on others.
      '--disable-lcd-text',
      // Only with a screen that is so by itself, and not by emulation, are there half pixels.
      `--force-device-scale-factor=${SCALE}`,
    ],
  });
};

/** Specimens that show a layer over the page once their button is pressed. */
const LAYER = /Modal|Dialog|Drawer|Sheet|Popover|Dropdown|Command|Toast|Menu|Cover|Tip/;

/** Time that a scene gets: as much on the page's clock as any entrance takes, in a few steps. */
const [ROUNDS, STEP_MS, FRAME_MS] = [4, 350, 20];

const NOON = new Date('2026-06-15T12:00:00Z');

export interface Point {
  readonly x: number;
  readonly y: number;
}

export type Pointer = 'finger' | 'mouse';

export interface Capture {
  readonly shown: Shown;
  readonly image: string;
  /** The same with continuous corners, which the engine draws and React Native Web cannot. */
  readonly continuous?: string;
  /** What a screen reader is told. The engine tells the system, and nothing to the page. */
  readonly semantics: string | undefined;
}

declare const kgxParity: PageApi;

/** A page with a clock that stands still, so two renderers show the same moment. */
export class ParityPage {
  private readonly page: Page;
  private readonly url: string;
  private readonly renderer: Renderer;

  private constructor(page: Page, url: string, renderer: Renderer) {
    this.page = page;
    this.url = url;
    this.renderer = renderer;
  }

  static async open(browser: Browser, url: string, renderer: Renderer): Promise<ParityPage> {
    const context = await browser.newContext({
      viewport: { width: 1000, height: 900 },
      deviceScaleFactor: SCALE,
      reducedMotion: 'reduce',
      timezoneId: 'UTC',
      locale: 'en-US',
      // A phone hears fingers. A browser's own page hears the mouse of a desktop.
      hasTouch: renderer === 'mobile',
    });
    // Glass that bends light needs a filter that only some browsers have, and no phone's views.
    // Both sides show the glass of the others: blur, tint and rim.
    await context.addInitScript(() => {
      const supports = CSS.supports.bind(CSS) as (...query: string[]) => boolean;
      CSS.supports = (...query: string[]) =>
        !query.some((part) => part.startsWith('url(')) && supports(...query);
      // Chrome says how many pixels of the real screen an element has, and not of the emulated one.
      Object.defineProperty(ResizeObserverEntry.prototype, 'devicePixelContentBoxSize', {
        get(this: ResizeObserverEntry) {
          const { width, height } = this.contentRect;
          return [{ inlineSize: width * devicePixelRatio, blockSize: height * devicePixelRatio }];
        },
      });
    });
    const page = await context.newPage();
    const parity = new ParityPage(page, url, renderer);
    page.on('pageerror', (error) => (parity.failure ??= error));
    await parity.reload();
    return parity;
  }

  async reload(): Promise<void> {
    await this.page.clock.install({ time: NOON });
    await this.page.goto(this.url);
    await this.page.waitForFunction(() => 'kgxParity' in globalThis);
    if (this.renderer === 'native') await this.page.evaluate(() => kgxParity.start());
    // Until here time goes on by itself. From here it goes only when `settle` says so.
    await this.page.clock.pauseAt(new Date(NOON.getTime() + 60_000));
  }

  list(): Promise<string[]> {
    return this.page.evaluate(() => kgxParity.list());
  }

  async show(scene: Omit<Scene, 'renderer'>): Promise<void> {
    this.failure = undefined;
    // Where the last press was, the pointer would light up whatever comes there now.
    await this.page.mouse.move(0, 899);
    // A specimen with a clock shows the same time on both sides, however long the last ones took.
    await this.page.clock.setSystemTime(NOON);
    await this.page.setViewportSize({ width: Math.max(scene.width, 320), height: 900 });
    await this.page.evaluate((next) => kgxParity.show(next), {
      ...scene,
      renderer: this.renderer,
    });
    await this.settle();
    // React Native for the web lets each text go the way of its own words, and those of the
    // specimens are English. Which way a layout puts a text is what these pictures are about.
    if (scene.condition === 'rtl' && this.renderer === 'mobile')
      await this.page.evaluate(() => {
        for (const text of document.querySelectorAll('[dir="auto"]')) text.removeAttribute('dir');
      });
  }

  /** Lets effects, measurements and entrances run, on the page's own clock. */
  private async settle(): Promise<void> {
    const engine = this.renderer === 'native';
    for (let round = 0; round < (engine ? 2 * ROUNDS : ROUNDS); round++) {
      // Pictures, fonts, frames of the browser and answers of an observer come in real time.
      await this.page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all(
          [...document.images].map((image) => image.decode().catch(() => undefined)),
        );
      });
      await this.page.waitForTimeout(FRAME_MS);
      // The engine paints its whole window for every frame, so it gets a few long ones.
      if (engine) await this.page.clock.fastForward(STEP_MS / 2);
      else await this.page.clock.runFor(STEP_MS);
    }
  }

  private failure: Error | undefined;
  private fingers?: Promise<CDPSession>;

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

  /** Where the first control is that a finger could press. */
  async findControl(): Promise<Point | undefined> {
    const control = this.page
      .locator('#stage :is(button, [role="button"], [role="switch"], [role="tab"])')
      .and(this.page.locator(':not([disabled], [aria-disabled="true"])'))
      .filter({ visible: true })
      .first();
    const box = (await control.count()) > 0 ? await control.boundingBox() : null;
    return box ? { x: box.x + box.width / 2, y: box.y + box.height / 2 } : undefined;
  }

  private async touch(
    type: 'touchStart' | 'touchEnd' | 'touchCancel',
    touchPoints: Point[],
  ): Promise<void> {
    // A finger that is down belongs to the session that put it there.
    this.fingers ??= this.page.context().newCDPSession(this.page);
    await (await this.fingers).send('Input.dispatchTouchEvent', { type, touchPoints });
  }

  /**
   * Presses and stays. The engine is on desktops and hears a mouse, which also lies over what it
   * presses. A phone hears a finger, and a control grows more under one. A browser has both.
   */
  async hold({ x, y }: Point, by: Pointer): Promise<void> {
    if (this.renderer === 'native')
      await this.page.evaluate(([left, top]) => kgxParity.hold(left, top), [x, y] as const);
    else if (by === 'finger') await this.touch('touchStart', [{ x, y }]);
    else {
      await this.page.mouse.move(x, y);
      await this.page.mouse.down();
    }
    await this.settle();
  }

  /** Takes it away without a press, which would open a menu into the next picture. */
  async letGo(by: Pointer): Promise<void> {
    if (this.renderer === 'native') return;
    if (by === 'finger') return this.touch('touchCancel', []);
    await this.page.mouse.move(0, 899);
    await this.page.mouse.up();
  }

  /** The focus goes to the first thing that takes it, as with a keyboard. */
  async focusFirst(): Promise<boolean> {
    await this.page.keyboard.press('Tab');
    await this.settle();
    return this.page.evaluate(
      () => document.activeElement !== null && document.activeElement !== document.body,
    );
  }

  /** Presses like a finger at this place. */
  async press({ x, y }: Point): Promise<void> {
    if (this.renderer === 'native')
      await this.page.evaluate(([left, top]) => kgxParity.press(left, top), [x, y] as const);
    else if (this.renderer === 'mobile') {
      await this.touch('touchStart', [{ x, y }]);
      await this.page.clock.runFor(60);
      await this.touch('touchEnd', []);
    } else {
      await this.page.mouse.move(x, y);
      await this.page.mouse.down();
      await this.page.clock.runFor(60);
      await this.page.mouse.up();
      // A finger that has left does not stay over the button as a mouse would.
      await this.page.mouse.move(0, 899);
    }
    await this.settle();
  }

  async capture(whole: boolean): Promise<Capture> {
    // A specimen that threw leaves an empty page, and its picture would be waited for in vain.
    if (this.failure) throw this.failure;
    const shown = await this.page.evaluate(() => kgxParity.measure());
    const engine = this.renderer === 'native';
    const size = { x: 0, y: 0, width: shown.width, height: Math.max(1, Math.ceil(shown.height)) };
    const quiet = { animations: 'disabled', caret: 'hide' } as const;
    const draw = async (): Promise<string> => {
      const picture = whole
        ? await this.page.screenshot(quiet)
        : engine
          ? await this.page.screenshot({ ...quiet, clip: size, fullPage: true })
          : await this.page.locator('#stage').screenshot(quiet);
      return picture.toString('base64');
    };
    const image = await draw();
    let continuous: string | undefined;
    if (this.renderer === 'dom') {
      await this.page.evaluate(() => (document.documentElement.dataset.corners = 'continuous'));
      continuous = await draw();
      await this.page.evaluate(() => delete document.documentElement.dataset.corners);
    }
    return {
      shown,
      image,
      ...(continuous === undefined ? {} : { continuous }),
      semantics: engine ? undefined : await this.page.locator('body').ariaSnapshot(),
    };
  }
}
