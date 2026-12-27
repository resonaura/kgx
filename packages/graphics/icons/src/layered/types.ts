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
