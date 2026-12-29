/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { ICON_HUES } from './hues.js';
import type { IconGlass } from './types.js';

/**
 * Glass of icons. A lens draws the picture behind it again in steps from its edge to its middle,
 * each step at a size of its own, which is what a bent surface does to the light. Glass of one size
 * all over only takes the light. Neither filters
 * nor a GPU are needed, so an icon is the same in a browser, in the engine and in a file.
 */

/**
 * A step moves the picture by less than a point of an icon in the Dock, and none is thinner than
 * a point: a renderer without a GPU for SVG draws the whole picture for each of them.
 */
const stepsOf = ({ zoom, rimZoom, bevel }: IconGlass): number =>
  Math.min(12, Math.ceil(Math.abs(zoom - rimZoom) * 40), Math.max(2, Math.ceil(bevel / 6)));
const CANVAS = 'maskUnits="userSpaceOnUse" x="0" y="0" width="1024" height="1024"';
const round = (value: number): number => Math.round(value * 1000) / 1000;

/** The masks of a lens, and the bent picture of the group `below`. */
export function lensOf(
  id: string,
  shape: string,
  below: string,
  glass: IconGlass,
  [x, y]: readonly [number, number] = [512, 512],
  /** The picture lets light through. */
  open = false,
): readonly [defs: string, picture: string] {
  const { zoom, rimZoom, bevel, across } = glass;
  // Steps on each other would add up where light comes through, so open glass only magnifies.
  const count = open ? 1 : stepsOf(glass);
  const masks: string[] = [
    `<path id="${id}" ${shape}/><clipPath id="${id}c"><path ${shape}/></clipPath>`,
  ];
  const cutAt = (step: number): number =>
    count === 1 ? 0 : round((bevel * step * 2) / (count - 1));
  const steps = Array.from({ length: count }, (_, step) => {
    const part = count === 1 ? 1 : step / (count - 1);
    // Steep at the edge and flat in the middle, as a drop is.
    const size = rimZoom + (zoom - rimZoom) * Math.sin((part * Math.PI) / 2);
    const cut = cutAt(step);
    const line = (color: string, width: number): string =>
      width === 0 ? '' : ` stroke="${color}" stroke-width="${width}"`;
    const use = (fill: string, stroke: string): string =>
      `<use href="#${id}" fill="${fill}"${stroke}/>`;
    const seen = use('#ffffff', line('#000000', cut));
    masks.push(`<mask id="${id}-${step}" ${CANVAS}>${seen}</mask>`);
    const wide = across === 'y' ? 1 : round(size);
    const high = across === 'x' ? 1 : round(size);
    const move = `translate(${round(x - x * wide)} ${round(y - y * high)}) scale(${wide} ${high})`;
    return `<g mask="url(#${id}-${step})"><use href="#${below}" transform="${move}"/></g>`;
  });
  return [masks.join(''), `<g clip-path="url(#${id}c)">${steps.join('')}</g>`];
}

/** What light does on glass: a thin bright edge towards it and away from it, colours just inside. */
export function glassLight(
  id: string,
  shape: string,
  strength: number,
  dispersion: number,
): readonly [defs: string, light: string] {
  const stops = [
    [0, 0.95],
    [0.28, 0.5],
    [0.5, 0.12],
    [0.74, 0.22],
    [1, 0.62],
  ] as const;
  const defs =
    `<clipPath id="${id}m"><path ${shape}/></clipPath>` +
    `<linearGradient id="${id}r" x1="0.2" y1="0" x2="0.8" y2="1">` +
    stops
      .map(
        ([at, opacity]) =>
          `<stop offset="${at}" stop-color="#ffffff" stop-opacity="${round(opacity * strength)}"/>`,
      )
      .join('') +
    '</linearGradient>';
  const line = (color: string, width: number, opacity: number, more = ''): string =>
    `<path ${shape} fill="none" stroke="${color}" stroke-width="${width}" stroke-opacity="${round(opacity)}"${more}/>`;
  const parted =
    dispersion > 0
      ? line(ICON_HUES.magenta, 14, 0.4 * dispersion, ' transform="translate(5 5)"') +
        line(ICON_HUES.cyan, 14, 0.4 * dispersion, ' transform="translate(-5 -5)"')
      : '';
  return [defs, `<g clip-path="url(#${id}m)">${parted}${line(`url(#${id}r)`, 9, 1)}</g>`];
}
