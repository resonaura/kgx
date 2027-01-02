/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostProgressiveBlurProps, HostVariableBlurProps, RenderContext } from '@kgx/host';
import { compileStyleToReactCss } from './react-dom.js';

const VARIABLE_TIERS = [
  { scale: 0.045, start: 0.0, end: 0.42, withScrim: false },
  { scale: 0.11, start: 0.1, end: 0.56, withScrim: false },
  { scale: 0.23, start: 0.22, end: 0.7, withScrim: false },
  { scale: 0.42, start: 0.36, end: 0.84, withScrim: false },
  { scale: 0.68, start: 0.5, end: 0.94, withScrim: false },
  { scale: 1.0, start: 0.64, end: 1.0, withScrim: true },
] as const;

export function renderDomProgressiveBlur(
  { maxRadius, start, edge = 'bottom', style }: HostProgressiveBlurProps,
  context: RenderContext,
): React.ReactElement {
  const { style: css } = compileStyleToReactCss(style, context);
  const layers =
    edge === 'top'
      ? [
          { amount: 1, mask: 'linear-gradient(#000 20%, transparent 75%)' },
          { amount: 0.5, mask: 'linear-gradient(#000 45%, transparent 90%)' },
          { amount: 1 / 6, mask: 'linear-gradient(#000 70%, transparent)' },
        ]
      : edge === 'left'
        ? [
            { amount: 1, mask: 'linear-gradient(to right, #000 20%, transparent 75%)' },
            { amount: 0.5, mask: 'linear-gradient(to right, #000 45%, transparent 90%)' },
            { amount: 1 / 6, mask: 'linear-gradient(to right, #000 70%, transparent)' },
          ]
        : edge === 'right'
          ? [0.25, 0.53, 1].map((amount, index) => {
              const begin = start + (1 - start) * index * 0.27;
              const end = start + ((1 - start) * (index + 1)) / 3;
              return {
                amount,
                mask: `linear-gradient(to right, transparent ${begin * 100}%, black ${end * 100}%)`,
              };
            })
          : [0.25, 0.53, 1].map((amount, index) => {
              const begin = start + (1 - start) * index * 0.27;
              const end = start + ((1 - start) * (index + 1)) / 3;
              return {
                amount,
                mask: `linear-gradient(transparent ${begin * 100}%, black ${end * 100}%)`,
              };
            });
  return (
    <span aria-hidden="true" style={{ ...css, pointerEvents: 'none', overflow: 'hidden' }}>
      {layers.map((layer) => (
        <span
          key={layer.amount}
          style={{
            position: 'absolute',
            inset: 0,
            borderRadius: 'inherit',
            backdropFilter: `blur(${Number((maxRadius * layer.amount).toFixed(2))}px)`,
            WebkitBackdropFilter: `blur(${Number((maxRadius * layer.amount).toFixed(2))}px)`,
            maskImage: layer.mask,
            WebkitMaskImage: layer.mask,
          }}
        />
      ))}
    </span>
  );
}

const SMOOTHER_SAMPLES = [
  [0, 0],
  [0.22, 0.075],
  [0.45, 0.41],
  [0.7, 0.84],
  [1, 1],
] as const;

function leadRampStops(fromPx: number, toPx: number): readonly string[] {
  const span = Math.max(1, toPx - fromPx);
  return SMOOTHER_SAMPLES.map(([t, alpha]) => {
    const pos = Math.round(fromPx + span * t);
    return `rgba(0,0,0,${alpha}) ${pos}px`;
  });
}

function trailRampStops(innerPx: number, outerPx: number): readonly string[] {
  const span = Math.max(1, innerPx - outerPx);
  return SMOOTHER_SAMPLES.map(([t, alpha]) => {
    const pos = Math.round(innerPx - span * t);
    const a = Number((1 - alpha).toFixed(3));
    return `rgba(0,0,0,${a}) calc(100% - ${pos}px)`;
  });
}

function axisMask(
  direction: 'to right' | 'to bottom',
  leadInset: number,
  trailInset: number,
  tierStart: number,
  tierEnd: number,
): string {
  const leadA = Math.round(leadInset * tierStart);
  const leadB = Math.round(leadInset * tierEnd);
  const trailOuter = Math.round(trailInset * tierStart);
  const trailInner = Math.round(trailInset * tierEnd);
  const stops: string[] = [];
  if (leadInset > 0) {
    stops.push(...leadRampStops(leadA, Math.max(leadA + 1, leadB)));
  } else {
    stops.push('black 0px');
  }
  if (trailInset > 0) {
    stops.push(...trailRampStops(Math.max(trailOuter + 1, trailInner), trailOuter));
  } else {
    stops.push('black 100%');
  }
  return `linear-gradient(${direction}, ${stops.join(', ')})`;
}

/**
 * DOM implementation of macOS variable backdrop blur (`CAFilter` `variableBlur` / feathered halo).
 * Stacks 4 multi-radius `backdrop-filter` tiers intersected with smooth feathered horizontal +
 * vertical masks so blur ramps gradually starting outside the container with zero hard edges.
 */
export function renderDomVariableBlur(
  {
    maxRadius,
    spread,
    cornerRadius = 28,
    bleed,
    scrimOpacity = 0,
    saturation = 1.08,
    style,
  }: HostVariableBlurProps,
  context: RenderContext,
): React.ReactElement {
  const { style: css } = compileStyleToReactCss(style, context);
  const left = bleed?.left ?? spread;
  const top = bleed?.top ?? spread;
  const right = bleed?.right ?? spread;
  const bottom = bleed?.bottom ?? spread;
  const dark = context.theme.mode === 'dark';
  const scrimBg =
    scrimOpacity > 0.001
      ? dark
        ? `rgba(10, 10, 14, ${scrimOpacity.toFixed(3)})`
        : `rgba(248, 248, 252, ${scrimOpacity.toFixed(3)})`
      : undefined;

  const cornerR = (a: number, b: number, shrink: number): string =>
    a > 2 && b > 2 ? `${Math.round(cornerRadius + Math.min(a, b) * shrink)}px` : '0px';

  return (
    <span aria-hidden="true" style={{ ...css, pointerEvents: 'none', overflow: 'hidden' }}>
      {VARIABLE_TIERS.map((tier) => {
        const hMask = axisMask('to right', left, right, tier.start, tier.end);
        const vMask = axisMask('to bottom', top, bottom, tier.start, tier.end);
        // Elliptical radial mask rounds the halo silhouette smoothly instead of forming a sharp box.
        const cx = left > right ? 68 : right > left ? 32 : 50;
        const cy = bottom > top ? 42 : top > bottom ? 58 : 50;
        const rInner = Math.round(52 - tier.start * 16);
        const rOuter = Math.round(98 - tier.start * 18);
        const rMask = `radial-gradient(ellipse 84% 78% at ${cx}% ${cy}%, black ${rInner}%, transparent ${rOuter}%)`;
        const mask = `${hMask}, ${vMask}, ${rMask}`;
        const blurPx = Number((maxRadius * tier.scale).toFixed(2));
        const satPart =
          tier.withScrim && Math.abs(saturation - 1) > 0.01 ? ` saturate(${saturation})` : '';
        const filter = `blur(${blurPx}px)${satPart}`;
        const shrink = 1 - tier.start * 0.5;
        return (
          <span
            key={tier.scale}
            style={{
              position: 'absolute',
              inset: 0,
              borderTopLeftRadius: cornerR(left, top, shrink),
              borderTopRightRadius: cornerR(right, top, shrink),
              borderBottomRightRadius: cornerR(right, bottom, shrink),
              borderBottomLeftRadius: cornerR(left, bottom, shrink),
              backdropFilter: filter,
              WebkitBackdropFilter: filter,
              backgroundColor: tier.withScrim ? scrimBg : undefined,
              maskImage: mask,
              WebkitMaskImage: mask,
              maskComposite: 'intersect',
              WebkitMaskComposite: 'source-in',
            }}
          />
        );
      })}
    </span>
  );
}
