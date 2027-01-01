/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/**
 * The page that MapLibre believes to run in, on a system without one. The build of the library
 * puts these in the place of the names of a page, so nothing else in the program sees them.
 */
import type { Canvas, createCanvas, loadImage, SKRSContext2D } from '@napi-rs/canvas';
import { keptFetch } from './kept.js';
import { Pixels } from './pixels.js';

/** What MapLibre draws with. The context of the system can be as large as is asked for. */
interface Card {
  dispose?(): void;
  resize(width: number, height: number): void;
}
type Frames = (width: number, height: number, pixels: Uint8Array) => void;

/** What draws on this system. It has native parts, so the program gives it. */
export interface Drawing {
  readonly createNativeWebGL2Context: (
    canvas: { width: number; height: number },
    how: Record<string, unknown> | undefined,
    show: Frames,
  ) => Card;
  readonly createCanvas: typeof createCanvas;
  readonly loadImage: typeof loadImage;
}
type Picture = InstanceType<typeof Canvas>;

let given: Drawing | undefined;
export const useDrawing = (drawing: Drawing): void => void (given = drawing);
export function drawing(): Drawing {
  if (!given) throw new Error('A map was opened before the drawing of the system was given.');
  return given;
}

const none = (): void => undefined;

class PageElement extends EventTarget {
  readonly tagName: string;
  readonly style: Record<string, string> = {};
  readonly children: PageElement[] = [];
  readonly classList = { add: none, remove: none, toggle: none, contains: () => false };
  readonly ownerDocument = undefined;
  className = '';
  textContent = '';
  readonly #attributes = new Map<string, string>();

  constructor(tag = 'div') {
    super();
    this.tagName = tag.toUpperCase();
  }
  get clientWidth(): number {
    return 0;
  }
  get clientHeight(): number {
    return 0;
  }
  appendChild<Child extends PageElement>(child: Child): Child {
    this.children.push(child);
    return child;
  }
  insertBefore<Child extends PageElement>(child: Child): Child {
    this.children.unshift(child);
    return child;
  }
  removeChild<Child extends PageElement>(child: Child): Child {
    const at = this.children.indexOf(child);
    if (at >= 0) this.children.splice(at, 1);
    return child;
  }
  remove(): void {
    this.children.length = 0;
  }
  setAttribute(name: string, value: unknown): void {
    this.#attributes.set(name, String(value));
  }
  removeAttribute(name: string): void {
    this.#attributes.delete(name);
  }
  getAttribute(name: string): string | null {
    return this.#attributes.get(name) ?? null;
  }
  getBoundingClientRect() {
    const { clientWidth: width, clientHeight: height } = this;
    return { x: 0, y: 0, left: 0, top: 0, right: width, bottom: height, width, height };
  }
  focus(): void {}
  blur(): void {}
  contains(): boolean {
    return false;
  }
  querySelector(): null {
    return null;
  }
  querySelectorAll(): readonly never[] {
    return [];
  }
}

/** A box for a map, as large as the surface that shows it. */
export class PageBox extends PageElement {
  readonly #size: () => { readonly width: number; readonly height: number };
  constructor(size: () => { readonly width: number; readonly height: number }) {
    super();
    this.#size = size;
  }
  override get clientWidth(): number {
    return this.#size().width;
  }
  override get clientHeight(): number {
    return this.#size().height;
  }
}

const shown = new WeakMap<object, Frames>();
/** Tells where the frames of a canvas go. */
export function showFrames(canvas: object, show: Frames): () => void {
  shown.set(canvas, show);
  return () => {
    shown.delete(canvas);
    if (canvas instanceof PageCanvas) canvas.release();
  };
}

/** A picture that was read. It is no canvas: MapLibre would take the `data` of one for pixels. */
class PageImageBitmap {
  readonly width: number;
  readonly height: number;
  readonly picture: Picture;
  constructor(picture: Picture) {
    this.width = picture.width;
    this.height = picture.height;
    this.picture = picture;
  }
  getContext(): SKRSContext2D {
    return this.picture.getContext('2d');
  }
  close(): void {}
}
async function readPicture(source: Blob): Promise<PageImageBitmap> {
  const { createCanvas, loadImage } = drawing();
  const image = await loadImage(Buffer.from(await source.arrayBuffer()));
  const canvas = createCanvas(image.width, image.height);
  canvas.getContext('2d').drawImage(image, 0, 0);
  return new PageImageBitmap(canvas);
}

function pen(canvas: Picture): SKRSContext2D {
  const context = canvas.getContext('2d');
  const read = context.getImageData.bind(context);
  const draw = context.drawImage.bind(context);
  return Object.assign(context, {
    drawImage: (image: PageImageBitmap | Picture, ...where: [number, number]) =>
      draw(image instanceof PageImageBitmap ? image.picture : image, ...where),
    getImageData: (...where: Parameters<typeof read>) => {
      const { data, width, height } = read(...where);
      return new Pixels(new Uint8ClampedArray(data), width, height);
    },
  });
}

/** Draws flat, or with the graphics card, whatever is asked of it first. */
class PageCanvas extends PageElement {
  #width = 300;
  #height = 150;
  #flat: Picture | undefined;
  #pen: SKRSContext2D | undefined;
  #card: Card | undefined;

  constructor() {
    super('canvas');
  }
  get width(): number {
    return this.#width;
  }
  set width(width: number) {
    this.#resize(width, this.#height);
  }
  get height(): number {
    return this.#height;
  }
  set height(height: number) {
    this.#resize(this.#width, height);
  }
  release(): void {
    this.#card?.dispose?.();
    this.#card = undefined;
  }
  #resize(width: number, height: number): void {
    if (width === this.#width && height === this.#height) return;
    this.#width = Math.max(1, Math.round(width));
    this.#height = Math.max(1, Math.round(height));
    if (this.#flat) {
      this.#flat.width = this.#width;
      this.#flat.height = this.#height;
    }
    this.#card?.resize(this.#width, this.#height);
  }
  getContext(kind: string, how?: Record<string, unknown>): unknown {
    if (kind === '2d') {
      this.#flat ??= drawing().createCanvas(this.#width, this.#height);
      this.#pen ??= pen(this.#flat);
      return this.#pen;
    }
    if (kind !== 'webgl2') return null;
    // MapLibre vector shaders already perform analytical anti-aliasing; disabling 4x MSAA on
    // offscreen pixel-readback surfaces eliminates the per-frame MSAA resolve blit.
    this.#card ??= drawing().createNativeWebGL2Context(
      this,
      { ...how, antialias: false },
      (width, height, pixels) => shown.get(this)?.(width, height, pixels),
    );
    return this.#card;
  }
}

/** There are no such things here, and nothing is one of them. */
class Never {
  static [Symbol.hasInstance](): boolean {
    return false;
  }
}

const FRAME_MS = 1000 / 60;
let frameSeq = 0;
let frameTimer: ReturnType<typeof setTimeout> | undefined;
let lastFrameAt = 0;
const frameQueue = new Map<number, (now: number) => void>();

/** Batches all rAF callers in the same frame tick onto one 60 Hz timer instead of halving FPS. */
const nextFrame = (draw: (now: number) => void): number => {
  const id = ++frameSeq;
  frameQueue.set(id, draw);
  if (frameTimer === undefined) {
    const now = performance.now();
    const wait = Math.max(1, lastFrameAt + FRAME_MS - now);
    frameTimer = setTimeout(() => {
      frameTimer = undefined;
      lastFrameAt = performance.now();
      const callbacks = [...frameQueue.values()];
      frameQueue.clear();
      for (const callback of callbacks) callback(lastFrameAt);
    }, wait);
  }
  return id;
};

const cancelNextFrame = (id: number): void => {
  frameQueue.delete(id);
  if (frameQueue.size === 0 && frameTimer !== undefined) {
    clearTimeout(frameTimer);
    frameTimer = undefined;
  }
};

class Page extends PageElement {
  readonly documentElement = new PageElement('html');
  readonly body = new PageElement('body');
  readonly visibilityState = 'visible';
  createElement(tag: string): PageElement {
    return tag.toLowerCase() === 'canvas' ? new PageCanvas() : new PageElement(tag);
  }
  createElementNS(_: string, tag: string): PageElement {
    return new PageElement(tag);
  }
  createTextNode(): PageElement {
    return new PageElement('#text');
  }
  createDocumentFragment(): PageElement {
    return new PageElement('#fragment');
  }
  getElementById(): null {
    return null;
  }
}

class PageWindow extends EventTarget {
  readonly document = new Page('#document');
  readonly navigator = globalThis.navigator;
  readonly location = { href: 'file:///map', origin: 'file://', protocol: 'file:', hash: '' };
  readonly devicePixelRatio = 1;
  readonly requestAnimationFrame = nextFrame;
  readonly cancelAnimationFrame = cancelNextFrame;
  readonly setTimeout = globalThis.setTimeout;
  readonly clearTimeout = globalThis.clearTimeout;
  readonly matchMedia = () => ({
    matches: false,
    addEventListener: none,
    removeEventListener: none,
  });
}

const page = new PageWindow();
const { document, location, devicePixelRatio, matchMedia } = page;
const { requestAnimationFrame, cancelAnimationFrame } = page;

export {
  cancelAnimationFrame,
  devicePixelRatio,
  document,
  keptFetch as fetch,
  location,
  matchMedia,
  Never as HTMLImageElement,
  Never as HTMLVideoElement,
  PageCanvas as HTMLCanvasElement,
  PageElement as HTMLElement,
  PageImageBitmap as ImageBitmap,
  page as self,
  page as window,
  readPicture as createImageBitmap,
  requestAnimationFrame,
  Pixels as ImageData,
};
/** Pictures are read back on a flat canvas instead, which is as quick here. */
export const OffscreenCanvas = undefined;
export const ResizeObserver = class {
  observe = none;
  unobserve = none;
  disconnect = none;
};
