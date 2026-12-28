/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  chain,
  dimmedColors,
  isPlain,
  mixColors,
  PLAIN,
  type ColorMatrix,
} from '../system/colors.js';

const ID = 'yuzu-screen-colors';
const SVG = 'http://www.w3.org/2000/svg';
const FADE_MS = 450;

/** The matrix of a filter of the page, which the page itself goes through. */
function filterOfPage(): SVGElement {
  const known = document.getElementById(ID)?.firstElementChild;
  if (known instanceof SVGElement) return known;
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.setAttribute('aria-hidden', 'true');
  svg.style.position = 'absolute';
  const filter = document.createElementNS(SVG, 'filter');
  filter.id = ID;
  filter.setAttribute('color-interpolation-filters', 'sRGB');
  const matrix = document.createElementNS(SVG, 'feColorMatrix');
  matrix.setAttribute('type', 'matrix');
  filter.append(matrix);
  svg.append(filter);
  document.body.append(svg);
  return matrix;
}

/** How much darker the page is when the display is at its darkest. It never goes out. */
const DARKEST = 0.75;

export interface PageDisplay {
  readonly setColors: (colors: ColorMatrix | null) => void;
  /** From 0 to 100. A page cannot reach the lamp of the display, so it draws darker colours. */
  readonly setBrightness: (brightness: number) => void;
}

/** What a display does to its picture, done to a page, with a short way from one to the next. */
export function pageDisplay(): PageDisplay {
  let now: ColorMatrix = PLAIN;
  let frame = 0;
  let wanted: ColorMatrix = PLAIN;
  let dimmed = 0;
  const paint = (): void => {
    if (typeof document === 'undefined') return;
    cancelAnimationFrame(frame);
    const [from, to] = [now, chain(wanted, dimmedColors(dimmed))];
    if (isPlain(from) && isPlain(to)) return;
    const matrix = filterOfPage();
    const root = document.documentElement;
    const show = (next: ColorMatrix): void => {
      now = next;
      matrix.setAttribute('values', next.map((part) => part.toFixed(4)).join(' '));
      root.style.filter = isPlain(next) ? '' : `url(#${ID})`;
    };
    const began = performance.now();
    const step = (): void => {
      const part = Math.min(1, (performance.now() - began) / FADE_MS);
      show(part === 1 ? to : mixColors(from, to, part));
      if (part < 1) frame = requestAnimationFrame(step);
    };
    step();
  };
  return {
    setColors: (colors) => {
      wanted = colors ?? PLAIN;
      paint();
    },
    setBrightness: (brightness) => {
      dimmed = (1 - brightness / 100) * DARKEST;
      paint();
    },
  };
}
