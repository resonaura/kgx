/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import * as React from 'react';
import { createPortal } from 'react-dom';
import { computePopoverPosition, type HostPopoverProps, type RenderContext } from '@kgx/host';
import { compileStyleToReactCss } from './react-dom.js';
import { useDomShaderBackdrop } from './shader/manager.js';

export { computePopoverPosition, type PopoverRect } from '@kgx/host';

const MIN_POPOVER_Z_INDEX = 1100;

type PopoverRegistrar = (ref: React.RefObject<HTMLDivElement | null>) => () => void;

const PopoverTreeContext = React.createContext<PopoverRegistrar | null>(null);

function placementTransformOrigin(
  resolvedPlacement: 'top' | 'bottom' | 'left' | 'right',
  align: 'start' | 'center' | 'end',
): string {
  const cross = align === 'start' ? '0%' : align === 'end' ? '100%' : '50%';
  if (resolvedPlacement === 'top') return `${cross} 100%`;
  if (resolvedPlacement === 'bottom') return `${cross} 0%`;
  if (resolvedPlacement === 'left') return `100% ${cross}`;
  return `0% ${cross}`;
}

/** Browser / Electron portal-backed popover that avoids ancestor backdrop-filter trapping. */
export function DomPopover({
  props,
  context,
}: {
  readonly props: HostPopoverProps;
  readonly context: RenderContext;
}): React.ReactElement {
  const anchorRef = React.useRef<HTMLDivElement>(null);
  const surfaceRef = React.useRef<HTMLDivElement>(null);
  const parentRegister = React.useContext(PopoverTreeContext);
  const descendantsRef = React.useRef(new Set<React.RefObject<HTMLDivElement | null>>());
  const registerDescendant = React.useCallback<PopoverRegistrar>(
    (ref) => {
      descendantsRef.current.add(ref);
      const unregisterParent = parentRegister?.(ref);
      return () => {
        descendantsRef.current.delete(ref);
        unregisterParent?.();
      };
    },
    [parentRegister],
  );
  React.useEffect(() => parentRegister?.(surfaceRef), [parentRegister]);
  const [coords, setCoords] = React.useState<{
    readonly top: number;
    readonly left: number;
    readonly placement: 'top' | 'bottom' | 'left' | 'right';
  } | null>(null);

  const {
    open,
    closing = false,
    placement,
    placementStrategy = 'flip',
    align = 'start',
    onOpenChange,
    portal,
    anchorPoint,
    viewportEdge,
  } = props;
  // The first, hidden measure stays inline for server rendering. Observe the new surface
  // again after the portal mounts so a different submenu height also repositions the menu.
  const bodyLayer =
    !portal &&
    !!(props.viewportLayer || anchorPoint) &&
    coords !== null &&
    typeof document !== 'undefined';
  const resolvedPlacementRef = React.useRef(props.onResolvedPlacementChange);
  resolvedPlacementRef.current = props.onResolvedPlacementChange;
  const lastReportedPlacementRef = React.useRef<'top' | 'bottom' | 'left' | 'right' | null>(null);

  const anchorX = anchorPoint?.x;
  const anchorY = anchorPoint?.y;

  React.useLayoutEffect(() => {
    if (!open) {
      setCoords(null);
      lastReportedPlacementRef.current = null;
      return undefined;
    }
    const updatePosition = () => {
      const anchorEl = anchorRef.current;
      const surfaceEl = surfaceRef.current;
      if (!anchorEl || !surfaceEl || typeof window === 'undefined') return;
      const anchorRect = anchorEl.getBoundingClientRect();
      const surfaceRect = surfaceEl.getBoundingClientRect();
      const next = computePopoverPosition({
        anchor:
          anchorX !== undefined && anchorY !== undefined
            ? {
                left: anchorX,
                right: anchorX,
                top: anchorY,
                bottom: anchorY,
                width: 0,
                height: 0,
              }
            : viewportEdge === 'end'
              ? {
                  left: window.innerWidth - 8,
                  right: window.innerWidth - 8,
                  top: anchorRect.top,
                  bottom: anchorRect.bottom,
                  width: 0,
                  height: anchorRect.height,
                }
              : anchorRect,
        gap: anchorX !== undefined && anchorY !== undefined ? 0 : undefined,
        surface: {
          width: surfaceEl.offsetWidth || surfaceRect.width,
          height: surfaceEl.offsetHeight || surfaceRect.height,
        },
        viewport: { width: window.innerWidth, height: window.innerHeight },
        placement,
        placementStrategy,
        align,
      });
      if (lastReportedPlacementRef.current !== next.placement) {
        lastReportedPlacementRef.current = next.placement;
        resolvedPlacementRef.current?.(next.placement);
      }
      setCoords((prev) =>
        prev &&
        prev.top === next.top &&
        prev.left === next.left &&
        prev.placement === next.placement
          ? prev
          : { top: next.top, left: next.left, placement: next.placement },
      );
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    window.visualViewport?.addEventListener('scroll', updatePosition);
    window.visualViewport?.addEventListener('resize', updatePosition);
    let ro: ResizeObserver | undefined;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(updatePosition);
      if (anchorRef.current) ro.observe(anchorRef.current);
      if (surfaceRef.current) ro.observe(surfaceRef.current);
    }
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
      window.visualViewport?.removeEventListener('scroll', updatePosition);
      window.visualViewport?.removeEventListener('resize', updatePosition);
      ro?.disconnect();
    };
  }, [open, placement, placementStrategy, align, anchorX, anchorY, viewportEdge, bodyLayer]);

  React.useEffect(() => {
    if (!open || closing || typeof document === 'undefined') return undefined;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (surfaceRef.current?.contains(target) || anchorRef.current?.contains(target)) return;
      for (const descendant of descendantsRef.current) {
        if (descendant.current?.contains(target)) return;
      }
      onOpenChange(false);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [open, closing, onOpenChange]);

  const { style: anchorCss } = compileStyleToReactCss(props.anchorStyle, context);
  const {
    style: rawSurfaceCss,
    shaderId: surfaceShaderId,
    shaderBackdrop: surfaceShaderBackdrop,
  } = compileStyleToReactCss(props.surfaceStyle, context);
  useDomShaderBackdrop(surfaceRef, open && coords !== null ? surfaceShaderBackdrop : undefined);
  const {
    position: _position,
    top: _top,
    right: _right,
    bottom: _bottom,
    left: _left,
    marginTop: _marginTop,
    marginRight: _marginRight,
    marginBottom: _marginBottom,
    marginLeft: _marginLeft,
    ...cleanSurfaceCss
  } = rawSurfaceCss;
  const parsedZIndex =
    typeof cleanSurfaceCss.zIndex === 'number'
      ? cleanSurfaceCss.zIndex
      : Number(cleanSurfaceCss.zIndex) || 0;
  const resolvedPlacement = coords?.placement ?? placement;
  const transformOrigin =
    cleanSurfaceCss.transformOrigin ?? placementTransformOrigin(resolvedPlacement, align);

  const surfaceElement = open ? (
    <PopoverTreeContext.Provider value={registerDescendant}>
      <div
        ref={surfaceRef}
        id={props.id}
        role="dialog"
        className={props.className}
        data-kgx-kind="popover"
        data-placement={resolvedPlacement}
        data-closing={closing ? 'true' : undefined}
        data-kgx-shader={surfaceShaderId}
        style={{
          ...cleanSurfaceCss,
          transformOrigin,
          position: 'fixed',
          top: coords?.top ?? 0,
          left: coords?.left ?? 0,
          zIndex: Math.max(parsedZIndex, MIN_POPOVER_Z_INDEX),
          ...(coords === null && typeof window !== 'undefined' ? { visibility: 'hidden' } : {}),
        }}
      >
        {props.children}
      </div>
    </PopoverTreeContext.Provider>
  ) : null;

  return (
    <div ref={anchorRef} data-kgx-kind="popover-anchor" style={anchorCss}>
      {props.trigger}
      {/* A glass/transform ancestor establishes a containing block even for fixed descendants. */}
      {surfaceElement
        ? portal
          ? portal(surfaceElement)
          : bodyLayer
            ? createPortal(surfaceElement, document.body)
            : surfaceElement
        : null}
    </div>
  );
}
