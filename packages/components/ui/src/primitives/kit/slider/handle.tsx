/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { sliderContract } from '@kgx/contracts';
import { corners, pct, px, rgba, SolidMaterial } from '@kgx/ir';
import type { HostMotionLayerHandle } from '@kgx/host';
import { useSkin } from '../../../design/skin.js';
import {
  createLensMaterial,
  SLIDER_SIZES,
  THUMB_SHADOWS,
  type ControlSize,
} from '../../../tokens/controls.js';
import { useKgxUi } from '../../context.js';
import { Box } from '../../elements.js';
import { LensOverlay, useLensController } from '../lens-overlay.js';
import { createSpring, type Spring } from '../spring.js';
import { unit } from './scale.js';

export function SliderHandle({
  id,
  progress,
  trackWidth,
  size,
  railLayerRef,
  held,
}: {
  readonly id?: string;
  readonly progress: number;
  readonly trackWidth: number;
  readonly size: ControlSize;
  readonly railLayerRef: React.RefObject<HostMotionLayerHandle | null>;
  readonly held: boolean;
}) {
  const ctx = useKgxUi();
  const skin = useSkin(sliderContract.name);
  const dim = SLIDER_SIZES[size];
  const measured = trackWidth > dim.thumbWidth;
  const lensEnabled = measured && !ctx.viewport.reducedTransparency && skin.enabled('decoration');
  const ratioPct = progress * 100;
  const thumbLayerRef = React.useRef<HostMotionLayerHandle | null>(null);
  const lensController = useLensController();

  const liftStateRef = React.useRef({ lift: 0, held: false, movingRail: false });
  const liftSpringRef = React.useRef<Spring | null>(null);
  const reducedRef = React.useRef(ctx.viewport.reducedMotion);
  reducedRef.current = ctx.viewport.reducedMotion;

  const metricsRef = React.useRef({ dim, trackWidth, progress });
  metricsRef.current = { dim, trackWidth, progress };

  const computeThumbGeometry = React.useCallback(() => {
    const { dim: d, trackWidth: tw, progress: prog } = metricsRef.current;
    const cur = liftStateRef.current;
    const liftClamped = unit(cur.lift);
    const scale = 0.6 + 0.4 * Math.max(0, cur.lift);
    const w = Number((d.thumbBoxWidth * scale).toFixed(2));
    const h = Number((d.thumbBoxHeight * scale).toFixed(2));
    const top = Number(((d.height - h) * 0.5).toFixed(2));
    const hasMeasure = tw > d.thumbWidth;
    const travelPx = hasMeasure ? (tw - d.thumbWidth) * prog : 0;
    const centerX = d.thumbWidth * 0.5 + travelPx;
    const left = hasMeasure ? Number((centerX - w * 0.5).toFixed(2)) : undefined;
    return { left, top, width: w, height: h, liftClamped, prog };
  }, []);

  const syncCompositor = React.useCallback(() => {
    const cur = liftStateRef.current;
    const d = metricsRef.current.dim;
    const g = computeThumbGeometry();
    const railScaleY =
      (d.trackHeight + (d.magnifiedTrackHeight - d.trackHeight) * g.liftClamped) / d.trackHeight;
    if (cur.held || cur.movingRail) {
      cur.movingRail = cur.held || g.liftClamped > 0.008;
      railLayerRef.current?.set({ scaleY: cur.movingRail ? railScaleY : 1 });
      if (!cur.movingRail) railLayerRef.current?.settle?.();
    }
    thumbLayerRef.current?.set({
      ...(g.left !== undefined ? { left: g.left, x: 0 } : { x: -(g.width * g.prog) }),
      top: g.top,
      width: g.width,
      height: g.height,
      opacity: lensEnabled ? 1 - 0.9 * g.liftClamped : 1,
    });
    if (lensController.isActive && g.left !== undefined) {
      lensController.update({
        left: g.left,
        top: g.top,
        width: g.width,
        height: g.height,
        opacity: g.liftClamped,
      });
    }
    if (!cur.held && lensController.isActive && cur.lift <= 0.008) {
      lensController.hide();
    }
  }, [computeThumbGeometry, lensController, railLayerRef, lensEnabled]);

  React.useLayoutEffect(() => {
    syncCompositor();
  }, [progress, syncCompositor, trackWidth, dim]);

  React.useLayoutEffect(() => {
    const spring = createSpring(
      0,
      2000,
      80,
      (amount) => {
        liftStateRef.current.lift = amount;
        syncCompositor();
      },
      () => reducedRef.current,
    );
    liftSpringRef.current = spring;
    return () => {
      liftSpringRef.current = null;
      spring.stop();
    };
  }, [syncCompositor]);

  const lensMaterial = React.useMemo(() => {
    // The shader measures the bevel and its displacement in pixels. Scale both
    // with the lifted thumb to keep a clear center on the smaller capsules.
    const scale = dim.thumbBoxHeight / SLIDER_SIZES.lg.thumbBoxHeight;
    return createLensMaterial(ctx.theme, {
      refractionStrength: 24 * scale,
      ...(scale < 1 ? { bevelWidth: 13.28 * scale } : {}),
      chromaticDispersion: 0.85 * scale,
      blurRadius: 0,
    });
  }, [ctx.theme, dim]);

  React.useLayoutEffect(() => {
    liftStateRef.current.held = held;
    if (held && lensEnabled) {
      const { left, top, width, height, liftClamped } = computeThumbGeometry();
      lensController.show({ left, top, width, height, opacity: liftClamped });
    }
    liftSpringRef.current?.set(held ? 1 : 0);
  }, [held, lensEnabled, lensController, computeThumbGeometry, syncCompositor]);
  const initGeom = computeThumbGeometry();
  return (
    <>
      <Box
        id={id}
        ariaHidden
        motionLayer={{
          ...(initGeom.left !== undefined
            ? { left: initGeom.left, x: 0 }
            : { x: -(initGeom.width * progress) }),
          top: initGeom.top,
          width: initGeom.width,
          height: initGeom.height,
          opacity: lensEnabled ? 1 - 0.9 * initGeom.liftClamped : 1,
        }}
        motionLayerRef={thumbLayerRef}
        style={skin.style('thumb', {
          layout: {
            position: 'absolute',
            inset: {
              top: px(0),
              left: measured ? px(0) : pct(ratioPct),
            },
          },
          material: new SolidMaterial(rgba(255, 255, 255, 1)),
          corners: corners(999, 'round'),
          ...(ctx.theme.mode === 'light'
            ? { border: { width: 0.5, style: 'solid', color: rgba(0, 0, 0, 0.08) } }
            : {}),
          shadows: THUMB_SHADOWS,
          pointerEvents: 'none',
        })}
      />
      <LensOverlay
        controller={lensController}
        enabled={lensEnabled}
        material={lensMaterial}
        corners={corners(999, 'round')}
        shadows={THUMB_SHADOWS}
        rimRadiusPx={Math.round(dim.thumbBoxHeight / 2)}
        rimOpacity={0.94}
      />
    </>
  );
}
