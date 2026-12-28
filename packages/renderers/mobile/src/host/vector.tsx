/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { ReactNode } from 'react';
import { SvgXml } from 'react-native-svg';
import { buildKgxSvgSource, toSrgbCss, type HostVectorProps, type RenderContext } from '@kgx/host';
import { nativeRole } from './accessibility.js';
import { nativeStyle } from './style.js';
import { useInheritedText } from './text.js';

/** An icon or drawing. `currentColor` is the colour of the text around it, as in a browser. */
export function NativeVector({
  props,
  context,
}: {
  readonly props: HostVectorProps;
  readonly context: RenderContext;
}): ReactNode {
  const inherited = useInheritedText(context);
  const { width, height, stroke, ariaHidden, ariaLabel, role } = props;
  // A filled drawing has no stroke, and its colour is still that of the text.
  const painted = stroke && stroke !== 'currentColor' && stroke !== 'none';
  const color = toSrgbCss(String(painted ? stroke : inherited.color));
  // The shared source paints `currentColor` black, for renderers that tint the finished shape.
  const source =
    buildKgxSvgSource(props, undefined, String(inherited.fontFamily)) ?? props.rawSvgMarkup ?? null;
  const drawn = props.preserveColors ? source : source?.replaceAll('"#000"', `"${color}"`);
  const xml = drawn ? toSrgbCss(drawn) : null;
  return (
    <SvgXml
      xml={xml}
      width={width}
      height={height}
      color={color}
      accessible={!ariaHidden && ariaLabel !== undefined}
      accessibilityLabel={ariaLabel}
      role={ariaLabel ? (nativeRole(role) ?? 'img') : undefined}
      importantForAccessibility={ariaHidden ? 'no-hide-descendants' : 'auto'}
      style={props.style ? nativeStyle(props.style, context) : undefined}
    />
  );
}
