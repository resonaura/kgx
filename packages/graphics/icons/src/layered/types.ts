/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** A colour as `#rrggbb`, or two from the top to the bottom. */
export type IconPaint = string | readonly [top: string, bottom: string];

/**
 * What a part looks like in each theme of the icons. `tintable` is how bright the part is where
 * the theme takes the colours away, 0 to 1: clear and tinted icons are made of it.
 */
export interface IconColors {
  readonly light: IconPaint;
  /** As in the light theme where it is left out. */
  readonly dark?: IconPaint;
  /** Optional neutral glass paint for clear/tinted standalone objects. */
  readonly monochrome?: {
    readonly light: IconPaint;
    readonly dark: IconPaint;
    readonly lightOpacity: number;
    readonly darkOpacity: number;
  };
  readonly tintable: number | readonly [top: number, bottom: number];
}

/** One shape. Shapes of one layer that do not touch each get light on their own edge. */
export interface IconLayer extends IconColors {
  /** SVG path data on a canvas of 1024. */
  readonly path: string;
  readonly evenOdd?: boolean;
  readonly opacity?: number;
  /** Only the part inside of this other path is drawn. */
  readonly within?: string;
  /** Where the paint runs from its top to its bottom colour: x1, y1, x2, y2. */
  readonly run?: readonly [number, number, number, number];
  /** Paint that runs from a middle outwards instead: x, y and the radius. */
  readonly glow?: readonly [number, number, number];
  /** How much is left of the paint at its bottom, or at the edge of a glow. */
  readonly fade?: number;
  /** The middle that a lens of this shape magnifies around. That of the canvas unless given. */
  readonly middle?: readonly [number, number];
  /** Too fine for the smallest icons, which go without it. */
  readonly fine?: boolean;
  /** A hole in all that lies below, down to the plate, where the theme takes the colours away. */
  readonly cut?: boolean;
}

/** Glass that bends the picture behind it. */
export interface IconGlass {
  /** How much larger the picture is in the middle of the glass. */
  readonly zoom: number;
  /** How much larger it is at the edge. Below 1, the edge gathers what lies outside of it. */
  readonly rimZoom: number;
  /** How far the bend reaches in from the edge. */
  readonly bevel: number;
  /** Colours that part at the edge, 0 to 1. */
  readonly dispersion?: number;
  /** A bar bends the picture across itself only: `x` for one that stands, `y` for one that lies. */
  readonly across?: 'x' | 'y';
}

/** Layers that lie on one plate of glass: one shadow, one light, one translucency. */
export interface IconGroup {
  /** From the back to the front. */
  readonly layers: readonly IconLayer[];
  /** `chromatic` falls in the colours of the group itself. */
  readonly shadow?: { readonly kind: 'neutral' | 'chromatic'; readonly opacity: number };
  /** Light along the edges. On unless it is false. */
  readonly specular?: boolean;
  /** How much of what lies behind shows through towards the bottom, 0 to 1. */
  readonly translucency?: number;
  /** The shapes are lenses, and their paint is what the glass is tinted with. */
  readonly glass?: IconGlass;
}

/**
 * An icon as a program ships it: a ground and groups of layers instead of finished pictures, so
 * that every theme of the icons is drawn from the same shapes.
 */
export interface LayeredIcon {
  readonly ground: Pick<IconColors, 'light' | 'dark'>;
  /** Draw the artwork without an app-tile ground or rim. */
  readonly unframed?: boolean;
  /** Optional artwork crop in the 1024-unit coordinate space. */
  readonly viewBox?: readonly [number, number, number, number];
  /** From the back to the front. */
  readonly groups: readonly IconGroup[];
}
