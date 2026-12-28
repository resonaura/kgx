/* @jsxImportSource @kgx/react */
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
import type { HostVectorProps } from '@kgx/host';
import type { RenderContext } from '@kgx/host';
import { colorToken } from '@kgx/ir';
import { resolveColorToCss } from '@kgx/host';
import { styleFor } from './style.js';
import { buildKgxSvgSource } from '@kgx/host';

export function KgxVector({
  props,
  context,
}: {
  readonly props: HostVectorProps;
  readonly context: RenderContext;
}) {
  const { id, width, height, stroke, ariaHidden, ariaLabel, style } = props;
  const resolved = style ? styleFor(style, context) : undefined;
  const rasterWidth =
    typeof width === 'number'
      ? width
      : typeof resolved?.width === 'number'
        ? resolved.width
        : props.viewWidth;
  const rasterHeight =
    typeof height === 'number'
      ? height
      : typeof resolved?.height === 'number'
        ? resolved.height
        : props.viewHeight;
  const source = buildKgxSvgSource(
    props,
    props.preserveColors
      ? {
          width: rasterWidth * context.viewport.dpr,
          height: rasterHeight * context.viewport.dpr,
        }
      : undefined,
    context.theme.palette.fontFamilies.sans,
  );
  if (props.preserveColors && source)
    return (
      <img
        testId={id}
        src={`data:image/svg+xml;utf8,${encodeURIComponent(source)}`}
        objectFit={props.preserveAspectRatio === 'none' ? 'fill' : 'contain'}
        role={ariaHidden ? 'presentation' : 'img'}
        aria-label={ariaHidden ? undefined : ariaLabel}
        style={{
          ...resolved,
          width: typeof width === 'number' || width === '100%' ? width : resolved?.width,
          height: typeof height === 'number' || height === '100%' ? height : resolved?.height,
        }}
      />
    );
  const explicitTint =
    (stroke && stroke !== 'currentColor' && stroke !== 'none' ? stroke : undefined) ??
    (props.fill && props.fill !== 'currentColor' && props.fill !== 'none' ? props.fill : undefined);
  return (
    <svg
      testId={id}
      source={source}
      role={ariaHidden ? 'presentation' : 'img'}
      aria-label={ariaHidden ? undefined : ariaLabel}
      style={{
        ...resolved,
        width: typeof width === 'number' || width === '100%' ? width : resolved?.width,
        height: typeof height === 'number' ? height : resolved?.height,
        color:
          explicitTint ??
          resolved?.color ??
          resolveColorToCss(colorToken('textPrimary'), context.theme, false),
      }}
    />
  );
}
