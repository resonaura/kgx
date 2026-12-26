/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { mergeMotionLayerIntoStyle } from '@kgx/host';
import type { HostBoxProps, HostMotionLayerHandle, ImperativeLayerValues } from '@kgx/host';
import { assignRef } from '@kgx/host';
import { notifyDomShaderBackdrop } from '../shader/manager.js';

export { mergeMotionLayerIntoStyle };

function formatTransform(state: ImperativeLayerValues): string {
  const parts: string[] = [];
  const tx = (state.left ?? 0) + (state.x ?? 0);
  const ty = (state.top ?? 0) + (state.y ?? 0);
  if (Math.abs(tx) > 1e-4 || Math.abs(ty) > 1e-4) {
    parts.push(`translate3d(${tx}px, ${ty}px, 0)`);
  }
  if (state.scale !== undefined && Math.abs(state.scale - 1) > 1e-4) {
    parts.push(`scale(${state.scale})`);
  }
  if (
    (state.scaleX !== undefined && Math.abs(state.scaleX - 1) > 1e-4) ||
    (state.scaleY !== undefined && Math.abs(state.scaleY - 1) > 1e-4)
  ) {
    parts.push(`scale(${state.scaleX ?? 1}, ${state.scaleY ?? 1})`);
  }
  return parts.join(' ');
}

interface AppliedDomCache {
  width?: string;
  height?: string;
  opacity?: string;
  visibility?: string;
  transform?: string;
}

function applyLayerToDom(
  el: HTMLElement,
  state: ImperativeLayerValues,
  cache: AppliedDomCache,
  verifyDom = false,
): void {
  let shaderLayoutChanged = false;
  if (state.width !== undefined) {
    const w = `${state.width}px`;
    if (cache.width !== w || (verifyDom && el.style.width !== w)) {
      cache.width = w;
      el.style.width = w;
      shaderLayoutChanged = true;
    }
  }
  if (state.height !== undefined) {
    const h = `${state.height}px`;
    if (cache.height !== h || (verifyDom && el.style.height !== h)) {
      cache.height = h;
      el.style.height = h;
      shaderLayoutChanged = true;
    }
  }
  if (state.opacity !== undefined) {
    const op = String(state.opacity);
    if (cache.opacity !== op || (verifyDom && el.style.opacity !== op)) {
      cache.opacity = op;
      el.style.opacity = op;
    }
    const vis = state.opacity <= 0.004 ? 'hidden' : '';
    if (cache.visibility !== vis || (verifyDom && el.style.visibility !== vis)) {
      cache.visibility = vis;
      el.style.visibility = vis;
      if (vis === '') shaderLayoutChanged = true;
    }
  }
  if (
    state.left !== undefined ||
    state.top !== undefined ||
    state.x !== undefined ||
    state.y !== undefined ||
    state.scale !== undefined ||
    state.scaleX !== undefined ||
    state.scaleY !== undefined
  ) {
    const tf = formatTransform(state);
    if (cache.transform !== tf || (verifyDom && el.style.transform !== tf)) {
      cache.transform = tf;
      el.style.transform = tf;
    }
  }
  if (shaderLayoutChanged && el.style.visibility !== 'hidden') {
    notifyDomShaderBackdrop(el);
  }
}

/**
 * Imperative DOM compositor layer folding `(left, top)` into GPU-composited
 * `translate3d(...)`, deduplicating DOM style writes, and hiding `opacity: 0`
 * backdrop lenses via `visibility: hidden` so zero React commits or Blink
 * layout reflows occur during sliding or settling.
 */
export function DomImperativeMotionBox({
  props,
  render,
}: {
  readonly props: HostBoxProps;
  readonly render: (props: HostBoxProps) => React.ReactElement;
}): React.ReactElement {
  const nodeRef = React.useRef<HTMLElement | null>(null);
  const stateRef = React.useRef<ImperativeLayerValues>(props.motionLayer ?? {});
  const cacheRef = React.useRef<AppliedDomCache>({});

  const handle = React.useMemo<HostMotionLayerHandle>(
    () => ({
      set(next) {
        stateRef.current = { ...stateRef.current, ...next };
        if (nodeRef.current) applyLayerToDom(nodeRef.current, stateRef.current, cacheRef.current);
      },
    }),
    [],
  );

  React.useLayoutEffect(() => {
    assignRef(props.motionLayerRef, handle);
    return () => assignRef(props.motionLayerRef, null);
  }, [handle, props.motionLayerRef]);

  React.useLayoutEffect(() => {
    if (nodeRef.current) applyLayerToDom(nodeRef.current, stateRef.current, cacheRef.current, true);
  });

  const setDomRef = React.useCallback(
    (value: unknown) => {
      const el = value instanceof HTMLElement ? value : null;
      nodeRef.current = el;
      cacheRef.current = {};
      if (el) applyLayerToDom(el, stateRef.current, cacheRef.current);
      assignRef(props.boxRef, value);
    },
    [props.boxRef],
  );

  const liveLayer: ImperativeLayerValues | undefined = props.motionLayer
    ? { ...props.motionLayer, ...stateRef.current }
    : Object.keys(stateRef.current).length > 0
      ? stateRef.current
      : undefined;

  const merged = mergeMotionLayerIntoStyle(props.style, liveLayer);
  const initiallyHidden = (liveLayer?.opacity ?? 1) <= 0.004;

  return render({
    ...props,
    style: merged,
    surfaceTokens: initiallyHidden
      ? { ...props.surfaceTokens, visibility: 'hidden' }
      : props.surfaceTokens,
    boxRef: setDomRef,
    motionLayer: undefined,
    motionLayerRef: undefined,
  });
}
