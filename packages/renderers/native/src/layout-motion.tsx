/* @jsxImportSource @kgx/react */
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  animate,
  useKazumiGX,
  useMotionValue,
  type MotionEase,
  type MotionStyle,
  type MotionTargetStyle,
  type MotionTargetValue,
  type PublicInstance,
  type StyleDesc,
} from '@kgx/react';
import type { UiMotionEase, UiMotionSpec, UiMotionTarget, UiMotionValue } from '@kgx/ir';
import { assignRef } from '@kgx/host';

export function kgxMotionEase(ease: UiMotionEase | undefined): MotionEase | undefined {
  return !ease
    ? undefined
    : Array.isArray(ease)
      ? [ease[0], ease[1], ease[2], ease[3]]
      : (ease as MotionEase);
}

const kgxMotionValue = (value: UiMotionValue): MotionTargetValue =>
  typeof value === 'number' ? value : [...value];

export function kgxMotionInitial(initial: UiMotionSpec['initial']): MotionStyle | false {
  if (!initial) return false;
  return { ...initial, ...(initial.blur !== undefined ? { blur: initial.blur } : {}) };
}

export function kgxMotionTarget(animateSpec: UiMotionTarget): MotionTargetStyle {
  const out: MotionTargetStyle = {};
  if (animateSpec.opacity !== undefined) out.opacity = kgxMotionValue(animateSpec.opacity);
  if (animateSpec.left !== undefined) out.left = kgxMotionValue(animateSpec.left);
  if (animateSpec.x !== undefined) out.x = kgxMotionValue(animateSpec.x);
  if (animateSpec.y !== undefined) out.y = kgxMotionValue(animateSpec.y);
  if (animateSpec.scale !== undefined) out.scale = kgxMotionValue(animateSpec.scale);
  if (animateSpec.scaleX !== undefined) out.scaleX = kgxMotionValue(animateSpec.scaleX);
  if (animateSpec.scaleY !== undefined) out.scaleY = kgxMotionValue(animateSpec.scaleY);
  if (animateSpec.rotate !== undefined) out.rotate = kgxMotionValue(animateSpec.rotate);
  if (animateSpec.blur !== undefined) out.blur = kgxMotionValue(animateSpec.blur);
  return out;
}

export function kgxStaticMotionStyle(motionSpec: UiMotionSpec): MotionStyle {
  const end = (value: UiMotionTarget[keyof UiMotionTarget]): number | undefined => {
    if (value === undefined || typeof value === 'number') return value;
    return value.findLast((v): v is number => typeof v === 'number');
  };
  const { animate: a } = motionSpec;
  return {
    opacity: end(a.opacity),
    left: end(a.left),
    x: end(a.x),
    y: end(a.y),
    scale: end(a.scale),
    scaleX: end(a.scaleX),
    scaleY: end(a.scaleY),
    rotate: end(a.rotate),
    blur: end(a.blur),
  };
}

export function KgxLayoutBox({
  layoutTransition,
  reducedMotion,
  boxRef,
  style,
  elementProps,
}: {
  readonly layoutTransition: string;
  readonly reducedMotion: boolean;
  readonly boxRef?: React.Ref<unknown>;
  readonly style: StyleDesc;
  readonly elementProps: Omit<import('@kgx/react').Props, 'ref' | 'style'>;
}) {
  const { renderer } = useKazumiGX();
  const tx = useMotionValue(0);
  const ty = useMotionValue(0);
  const [flipActive, setFlipActive] = useState(false);
  const nodeRef = useRef<PublicInstance | null>(null);
  const prevPosRef = useRef<{ x: number; y: number } | null>(null);
  const prevTokenRef = useRef<string>(layoutTransition);
  const stopRef = useRef<{
    x?: () => void;
    y?: () => void;
    settle?: ReturnType<typeof setTimeout>;
  }>({});

  useLayoutEffect(() => {
    const instance = nodeRef.current;
    if (!instance || !renderer?.getElementBounds) return;
    const inFlightX = tx.get();
    const inFlightY = ty.get();
    if (inFlightX !== 0) tx.jump(0);
    if (inFlightY !== 0) ty.jump(0);

    const bounds = renderer.getElementBounds(instance.id);
    if (!bounds || (bounds.width === 0 && bounds.height === 0)) return;
    const scrollState = renderer.getScrollState?.('main-scroll');
    const docX = bounds.x - (scrollState?.offsetX ?? 0);
    const docY = bounds.y - (scrollState?.offsetY ?? 0);

    const prev = prevPosRef.current;
    const tokenChanged = prevTokenRef.current !== layoutTransition;
    prevTokenRef.current = layoutTransition;
    prevPosRef.current = { x: docX, y: docY };

    if (!reducedMotion && prev && tokenChanged) {
      const dx = prev.x + inFlightX - docX;
      const dy = prev.y + inFlightY - docY;
      if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
        stopRef.current.x?.();
        stopRef.current.y?.();
        if (stopRef.current.settle) clearTimeout(stopRef.current.settle);
        tx.jump(dx);
        ty.jump(dy);
        setFlipActive(true);
        const animX = animate(tx, 0, { duration: 0.32, ease: [0.22, 0.8, 0.22, 1] });
        const animY = animate(ty, 0, { duration: 0.32, ease: [0.22, 0.8, 0.22, 1] });
        const settle = setTimeout(() => setFlipActive(false), 350);
        stopRef.current = { x: animX.stop, y: animY.stop, settle };
      }
    }
  }, [layoutTransition, reducedMotion, renderer, tx, ty]);

  useEffect(
    () => () => {
      stopRef.current.x?.();
      stopRef.current.y?.();
      if (stopRef.current.settle) clearTimeout(stopRef.current.settle);
    },
    [],
  );

  if (!flipActive) {
    return (
      <div
        {...elementProps}
        ref={(node: PublicInstance | null) => {
          nodeRef.current = node;
          if (boxRef) assignRef(boxRef, node);
        }}
        style={style}
      />
    );
  }

  const existingBinds = Array.isArray(style.motionBind)
    ? style.motionBind
    : style.motionBind
      ? [style.motionBind]
      : [];

  return (
    <div
      {...elementProps}
      ref={(node: PublicInstance | null) => {
        nodeRef.current = node;
        if (boxRef) assignRef(boxRef, node);
      }}
      style={{
        ...style,
        motionBind: [...existingBinds, tx.bind('translateX'), ty.bind('translateY')],
      }}
    />
  );
}
