/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
import * as React from 'react';
import { resolveStyleForViewport } from '@kgx/ir';
import type { KgxUiContextValue } from './context.js';
import { responsiveWidth, type HostBoxProps, type HostPressableProps } from '@kgx/host';
import { GlassRim } from './glass-rim.js';
import { singleOutline } from './outline.js';

function withRim<T extends HostBoxProps | HostPressableProps>(input: T, ctx: KgxUiContextValue): T {
  const props = singleOutline(input, ctx);
  const style = resolveStyleForViewport(props.style ?? {}, responsiveWidth(ctx));
  if (!style.glassRim || ctx.viewport.reducedTransparency) return props;
  const options = typeof style.glassRim === 'object' ? style.glassRim : {};
  const radius = options.radiusPx ?? style.corners?.topLeft;
  return {
    ...props,
    style: { ...props.style, layout: { position: 'relative', ...props.style?.layout } },
    children: (
      <>
        {props.children}
        <GlassRim
          key="style-rim"
          preset="card"
          radiusPx={radius}
          continuous={style.corners?.shape === 'superellipse'}
          {...options}
        />
      </>
    ),
  };
}

/** Adds an inert optical overlay within the existing surface, without a layout wrapper. */
export function renderBoxWithRim(props: HostBoxProps, ctx: KgxUiContextValue) {
  return ctx.contentHost.renderBox(withRim(props, ctx), ctx);
}
export function renderPressableWithRim(props: HostPressableProps, ctx: KgxUiContextValue) {
  return ctx.contentHost.renderPressable(withRim(props, ctx), ctx);
}
