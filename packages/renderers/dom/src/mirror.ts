/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** The attribute that a box with a `mirrorName` has on a page. */
export const MIRROR_NAME = 'data-kgx-mirror';

/** Pictures that change without a change of the page are copied this often. */
const MOVING_MS = 66;

type Pixels = HTMLCanvasElement | HTMLVideoElement;

const isPixels = (node: Node): node is Pixels =>
  node instanceof HTMLCanvasElement || node instanceof HTMLVideoElement;

function copyPixels(from: Pixels, to: HTMLCanvasElement): void {
  const video = from instanceof HTMLVideoElement;
  const width = video ? from.videoWidth : from.width;
  const height = video ? from.videoHeight : from.height;
  if (width === 0 || height === 0) return;
  if (to.width !== width) to.width = width;
  if (to.height !== height) to.height = height;
  const context = to.getContext('2d');
  context?.clearRect(0, 0, width, height);
  context?.drawImage(from, 0, 0);
}

/**
 * Keeps a copy of `source` in `target`, stretched over it. Only what changes in the source is
 * changed in the copy, once in a frame, so that a window at rest costs nothing.
 */
export class PageMirror {
  private readonly copies = new Map<Node, Node>();
  private readonly pixels = new Map<Pixels, HTMLCanvasElement>();
  private readonly changes: MutationObserver;
  private readonly sizes: ResizeObserver;
  private moving: ReturnType<typeof setInterval> | undefined;

  constructor(
    private readonly source: HTMLElement,
    private readonly target: HTMLElement,
  ) {
    this.changes = new MutationObserver((records) => this.follow(records));
    this.sizes = new ResizeObserver(() => this.fit());
    target.replaceChildren(this.copy(source));
    this.fit();
    this.watchPixels();
    source.addEventListener('scroll', this.scrolled, { capture: true, passive: true });
    this.sizes.observe(source);
    this.sizes.observe(target);
    this.changes.observe(source, {
      subtree: true,
      childList: true,
      attributes: true,
      characterData: true,
    });
  }

  close(): void {
    this.changes.disconnect();
    this.sizes.disconnect();
    clearInterval(this.moving);
    this.source.removeEventListener('scroll', this.scrolled, { capture: true });
    this.target.replaceChildren();
  }

  private copy(node: Node): Node {
    let made: Node;
    if (isPixels(node)) {
      const canvas = document.createElement('canvas');
      this.pixels.set(node, canvas);
      made = canvas;
    } else {
      made = node.cloneNode(false);
    }
    this.copies.set(node, made);
    if (node instanceof Element && made instanceof Element) {
      for (const name of node.getAttributeNames()) this.attribute(node, made, name);
    }
    if (!isPixels(node)) for (const child of node.childNodes) made.appendChild(this.copy(child));
    if (node instanceof Element && (node.scrollTop !== 0 || node.scrollLeft !== 0)) {
      requestAnimationFrame(() => this.scroll(node));
    }
    return made;
  }

  private forget(node: Node): void {
    this.copies.delete(node);
    if (isPixels(node)) this.pixels.delete(node);
    for (const child of node.childNodes) this.forget(child);
  }

  private attribute(from: Element, to: Element, name: string): void {
    // Of a name there is one on a page, and what is typed in a field is not an attribute of it.
    if (name === 'id' || name === MIRROR_NAME || name === 'autofocus') to.removeAttribute(name);
    else {
      const value = from.getAttribute(name);
      if (value === null) to.removeAttribute(name);
      else to.setAttribute(name, value);
    }
    if (from === this.source) this.place(to);
    if (from instanceof HTMLInputElement && to instanceof HTMLInputElement) to.value = from.value;
  }

  /** The copy lies in the corner of the mirror, wherever the source is. */
  private place(root: Element): void {
    if (!(root instanceof HTMLElement)) return;
    const { offsetWidth: width, offsetHeight: height } = this.source;
    Object.assign(root.style, {
      position: 'absolute',
      inset: 'auto',
      left: '0',
      top: '0',
      margin: '0',
      width: `${width}px`,
      height: `${height}px`,
      transformOrigin: '0 0',
      transform:
        width === 0 || height === 0
          ? 'none'
          : `scale(${this.target.clientWidth / width}, ${this.target.clientHeight / height})`,
    });
  }

  private fit(): void {
    const root = this.copies.get(this.source);
    if (root instanceof Element) this.place(root);
  }

  private follow(records: readonly MutationRecord[]): void {
    const renewed = new Set<Node>();
    for (const { type, target, attributeName } of records) {
      const made = this.copies.get(target);
      if (!made) continue;
      if (type === 'characterData') made.nodeValue = target.nodeValue;
      else if (type === 'attributes') {
        if (attributeName !== null && target instanceof Element && made instanceof Element) {
          this.attribute(target, made, attributeName);
        }
      } else renewed.add(target);
    }
    for (const node of renewed) this.renew(node);
    if (renewed.size > 0) this.watchPixels();
  }

  /** Copies the children that are new, and keeps the copies of the others. */
  private renew(node: Node): void {
    const made = this.copies.get(node);
    if (!made || isPixels(node)) return;
    const now = [...node.childNodes].map((child) => this.copies.get(child) ?? this.copy(child));
    const kept = new Set<Node>(now);
    const gone = [...made.childNodes].filter((child) => !kept.has(child));
    for (const child of gone) made.removeChild(child);
    now.forEach((child, at) => {
      const there = made.childNodes[at];
      if (there !== child) made.insertBefore(child, there ?? null);
    });
    for (const known of this.copies.keys()) {
      if (known !== this.source && !this.source.contains(known)) this.forget(known);
    }
  }

  private readonly scrolled = ({ target }: Event): void => {
    if (target instanceof Element) this.scroll(target);
  };

  private scroll(from: Element): void {
    const to = this.copies.get(from);
    if (!(to instanceof Element)) return;
    to.scrollTop = from.scrollTop;
    to.scrollLeft = from.scrollLeft;
  }

  private watchPixels(): void {
    const draw = (): void => this.pixels.forEach((to, from) => copyPixels(from, to));
    draw();
    clearInterval(this.moving);
    this.moving = this.pixels.size === 0 ? undefined : setInterval(draw, MOVING_MS);
  }
}
