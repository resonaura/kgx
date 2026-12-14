/* SPDX-License-Identifier: Apache-2.0. */
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { HostBoxProps, RenderContext } from '@kgx/host';
import { px } from '@kgx/ir';
import { NativeIrHostAdapter } from '@kgx/renderer-mobile/compilers';
import { KgxUiProvider, Skeleton, type SkeletonAnimationType } from '../../src/index.js';

class Capture extends NativeIrHostAdapter {
  readonly boxes: HostBoxProps[] = [];
  override renderBox(props: HostBoxProps, context: RenderContext) {
    this.boxes.push(props);
    return super.renderBox(props, context);
  }
}
function capture(
  animationType?: SkeletonAnimationType,
  reducedMotion = false,
  global?: SkeletonAnimationType,
) {
  const host = new Capture();
  renderToStaticMarkup(
    h(
      KgxUiProvider,
      { host, viewport: { reducedMotion }, extensions: { skeletonAnimationType: global } },
      h(Skeleton, { animationType, style: { layout: { width: px(80), height: px(24) } } }),
    ),
  );
  return host;
}

describe('Skeleton', () => {
  it('uses the existing material, clipped layout and shared motion ports for shimmer/pulse/none', () => {
    const shimmer = capture();
    const root = shimmer.boxes.find((box) => box.dataKind === 'skeleton');
    expect(root?.ariaHidden).toBe(true);
    expect(root?.style?.layout).toMatchObject({
      width: { unit: 'px', value: 80 },
      height: { unit: 'px', value: 24 },
      overflow: 'hidden',
    });
    expect(shimmer.boxes.find((box) => box.dataKind === 'skeleton-shimmer')?.motion).toMatchObject({
      animate: { x: [-72, 120] },
      repeat: 'Infinity',
    });
    const pulse = capture('pulse');
    expect(pulse.boxes.some((box) => box.dataKind === 'skeleton-shimmer')).toBe(false);
    expect(pulse.boxes.find((box) => box.dataKind === 'skeleton')?.motion).toMatchObject({
      animate: { opacity: [1, 0.45, 1] },
    });
    expect(capture('none').boxes.every((box) => box.motion === undefined)).toBe(true);
  });

  it('honors the shared provider default, individual overrides and reduced motion', () => {
    expect(
      capture(undefined, false, 'pulse').boxes.find((box) => box.dataKind === 'skeleton')?.motion
        ?.animate.opacity,
    ).toEqual([1, 0.45, 1]);
    expect(capture('none', false, 'pulse').boxes.every((box) => box.motion === undefined)).toBe(
      true,
    );
    for (const animation of ['pulse', 'shimmer'] as const)
      expect(capture(animation, true).boxes.every((box) => box.motion === undefined)).toBe(true);
  });

  it('renders decorative DOM content without exposing loading shapes as interactive controls', () => {
    const output = renderToStaticMarkup(
      h(KgxUiProvider, {}, h(Skeleton, { animationType: 'none', id: 'loading' })),
    );
    expect(output).toContain('aria-hidden="true"');
    expect(output).toContain('data-kgx-kind="skeleton"');
    expect(output).toContain('pointer-events:none');
  });
});
