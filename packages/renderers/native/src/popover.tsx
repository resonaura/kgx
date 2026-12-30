/* @jsxImportSource @kgx/react */
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { useKazumiGX, type EventPayload, type PublicInstance, type StyleDesc } from '@kgx/react';
import { floatingRootStyle } from '@kgx/react/floating';
import type { UiStyleSpec } from '@kgx/ir';
import type { RenderContext } from '@kgx/host';
import { subscribeKgxScroll } from './scroll-view.js';
import { KgxLayerContent } from './bubble.js';
import { styleFor } from './style.js';
import { textScope } from './text.js';

type PopoverRegistrar = (ref: RefObject<PublicInstance | null>) => () => void;

const PopoverTreeContext = createContext<PopoverRegistrar | null>(null);

function placementTransformOrigin(
  resolvedPlacement: 'top' | 'bottom' | 'left' | 'right',
  align: 'start' | 'center' | 'end',
): { readonly x: number; readonly y: number } {
  const cross = align === 'start' ? 0 : align === 'end' ? 1 : 0.5;
  if (resolvedPlacement === 'top') return { x: cross, y: 1 };
  if (resolvedPlacement === 'bottom') return { x: cross, y: 0 };
  if (resolvedPlacement === 'left') return { x: 1, y: cross };
  return { x: 0, y: cross };
}

export function KgxPopover({
  id,
  anchorPoint,
  viewportEdge,
  open,
  closing = false,
  placement,
  placementStrategy = 'flip',
  align = 'start',
  onOpenChange,
  onResolvedPlacementChange,
  anchorStyle,
  surfaceStyle,
  trigger,
  children,
  context,
}: {
  readonly id?: string;
  readonly anchorPoint?: { readonly x: number; readonly y: number };
  readonly viewportEdge?: 'end';
  readonly open: boolean;
  readonly closing?: boolean;
  readonly placement: 'top' | 'bottom' | 'left' | 'right';
  readonly placementStrategy?: 'flip' | 'more-space';
  readonly align?: 'start' | 'center' | 'end';
  readonly onOpenChange?: (open: boolean) => void;
  readonly onResolvedPlacementChange?: (placement: 'top' | 'bottom' | 'left' | 'right') => void;
  readonly anchorStyle: UiStyleSpec;
  readonly surfaceStyle: UiStyleSpec;
  readonly trigger: ReactNode;
  readonly children: ReactNode;
  readonly context: RenderContext;
}) {
  const { renderer } = useKazumiGX();
  const anchorRef = useRef<PublicInstance | null>(null);
  const dialogRef = useRef<PublicInstance | null>(null);
  const anchorDownRef = useRef(false);
  const parentRegister = useContext(PopoverTreeContext);
  const descendantsRef = useRef(new Set<RefObject<PublicInstance | null>>());
  const registerDescendant = useCallback<PopoverRegistrar>(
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
  useEffect(() => parentRegister?.(dialogRef), [parentRegister]);
  const [resolvedSide, setResolvedSide] = useState<'top' | 'bottom' | 'left' | 'right'>(placement);
  const [layoutReady, setLayoutReady] = useState(false);
  const resolvedPlacementRef = useRef(onResolvedPlacementChange);
  resolvedPlacementRef.current = onResolvedPlacementChange;
  const lastReportedRef = useRef<'top' | 'bottom' | 'left' | 'right' | null>(null);

  const computePlacement = useCallback((): {
    readonly side: 'top' | 'bottom' | 'left' | 'right';
    readonly measured: boolean;
  } => {
    if (anchorPoint) return { side: placement, measured: true };
    const anchorId = anchorRef.current?.id;
    const bounds = anchorId !== undefined ? renderer?.getElementBounds?.(anchorId) : undefined;
    if (!bounds || (bounds.width === 0 && bounds.height === 0)) {
      return { side: placement, measured: false };
    }
    const vw = context.viewport.width;
    const vh = context.viewport.height;
    const spaceAbove = Math.max(0, bounds.y - 16);
    const spaceBelow = Math.max(0, vh - (bounds.y + bounds.height) - 16);
    const spaceLeft = Math.max(0, bounds.x - 16);
    const spaceRight = Math.max(0, vw - (bounds.x + bounds.width) - 16);
    if (placementStrategy === 'more-space') {
      return {
        side:
          placement === 'top' || placement === 'bottom'
            ? spaceAbove > spaceBelow
              ? 'top'
              : 'bottom'
            : spaceLeft > spaceRight
              ? 'left'
              : 'right',
        measured: true,
      };
    }
    const dialogId = dialogRef.current?.id;
    const dialogBounds =
      dialogId !== undefined ? renderer?.getElementBounds?.(dialogId) : undefined;
    if (!dialogBounds || (dialogBounds.width === 0 && dialogBounds.height === 0)) {
      return { side: placement, measured: false };
    }
    if (placement === 'bottom' && dialogBounds.height > spaceBelow && spaceAbove > spaceBelow) {
      return { side: 'top', measured: true };
    }
    if (placement === 'top' && dialogBounds.height > spaceAbove && spaceBelow > spaceAbove) {
      return { side: 'bottom', measured: true };
    }
    if (placement === 'right' && dialogBounds.width > spaceRight && spaceLeft > spaceRight) {
      return { side: 'left', measured: true };
    }
    if (placement === 'left' && dialogBounds.width > spaceLeft && spaceRight > spaceLeft) {
      return { side: 'right', measured: true };
    }
    return { side: placement, measured: true };
  }, [
    anchorPoint,
    placement,
    placementStrategy,
    renderer,
    context.viewport.width,
    context.viewport.height,
  ]);

  const syncPlacement = useCallback(() => {
    if (!open) return;
    const { side: next, measured } = computePlacement();
    setResolvedSide((prev) => (prev === next ? prev : next));
    if (measured) setLayoutReady((prev) => (prev ? prev : true));
    if (lastReportedRef.current !== next) {
      lastReportedRef.current = next;
      resolvedPlacementRef.current?.(next);
    }
  }, [open, computePlacement]);

  const computed = open ? computePlacement() : { side: resolvedSide, measured: true };
  const effectiveSide = computed.side;
  const canMeasure = typeof renderer?.getElementBounds === 'function';
  const awaitingMeasure =
    open && !closing && !anchorPoint && canMeasure && !layoutReady && !computed.measured;

  useLayoutEffect(() => {
    if (!open) {
      lastReportedRef.current = null;
      setResolvedSide(placement);
      setLayoutReady(false);
      return;
    }
    syncPlacement();
  }, [open, placement, syncPlacement]);

  useEffect(() => {
    if (!open) return undefined;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const unsubscribe = subscribeKgxScroll(() => {
      syncPlacement();
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        syncPlacement();
      }, 16);
    });
    return () => {
      unsubscribe();
      if (timer !== null) clearTimeout(timer);
    };
  }, [open, syncPlacement]);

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
    opacity,
    ...innerStyle
  } = styleFor(surfaceStyle, context);

  const edgeAnchorPoint = (() => {
    if (viewportEdge !== 'end') return undefined;
    const anchorId = anchorRef.current?.id;
    const bounds = anchorId !== undefined ? renderer?.getElementBounds?.(anchorId) : undefined;
    const bottomY = bounds && bounds.height > 0 ? bounds.y + bounds.height : 30;
    return { x: Math.max(8, context.viewport.width - 8), y: bottomY + 8 };
  })();

  const transformOrigin =
    innerStyle.transformOrigin ??
    (anchorPoint
      ? { x: 0, y: 0 }
      : edgeAnchorPoint
        ? { x: 1, y: 0 }
        : placementTransformOrigin(effectiveSide, align));
  const positionedInnerStyle: StyleDesc = {
    ...innerStyle,
    transformOrigin,
    ...(awaitingMeasure ? { pointerEvents: 'none' } : {}),
  };

  // Explicit `transparent` background opts out of `AnchoredElement`'s `#1A1A1A`
  // opaque backing so Liquid Glass surfaces sample the real backdrop underneath.
  const effectiveOpacity = awaitingMeasure ? 0 : opacity;
  const effectivePointerEvents = awaitingMeasure ? 'none' : innerStyle.pointerEvents;
  const anchoredStyle: StyleDesc = {
    backgroundColor: 'transparent',
    ...(effectiveOpacity !== undefined ? { opacity: effectiveOpacity } : {}),
    ...(innerStyle.visibility !== undefined ? { visibility: innerStyle.visibility } : {}),
    ...(effectivePointerEvents !== undefined ? { pointerEvents: effectivePointerEvents } : {}),
    ...(innerStyle.borderRadius !== undefined ? { borderRadius: innerStyle.borderRadius } : {}),
    ...(innerStyle.borderTopLeftRadius !== undefined
      ? { borderTopLeftRadius: innerStyle.borderTopLeftRadius }
      : {}),
    ...(innerStyle.borderTopRightRadius !== undefined
      ? { borderTopRightRadius: innerStyle.borderTopRightRadius }
      : {}),
    ...(innerStyle.borderBottomRightRadius !== undefined
      ? { borderBottomRightRadius: innerStyle.borderBottomRightRadius }
      : {}),
    ...(innerStyle.borderBottomLeftRadius !== undefined
      ? { borderBottomLeftRadius: innerStyle.borderBottomLeftRadius }
      : {}),
    ...(innerStyle.cornerSmoothing !== undefined
      ? { cornerSmoothing: innerStyle.cornerSmoothing }
      : {}),
  };

  const isPointInInstance = (inst: PublicInstance | null, x: unknown, y: unknown): boolean => {
    const instId = inst?.id;
    if (instId === undefined || typeof x !== 'number' || typeof y !== 'number') return false;
    const bounds = renderer?.getElementBounds?.(instId);
    if (!bounds) return false;
    return (
      x >= bounds.x &&
      x <= bounds.x + bounds.width &&
      y >= bounds.y &&
      y <= bounds.y + bounds.height
    );
  };
  const isPointInTree = (x: unknown, y: unknown): boolean => {
    if (isPointInInstance(anchorRef.current, x, y)) return true;
    for (const descendant of descendantsRef.current) {
      if (isPointInInstance(descendant.current, x, y)) return true;
    }
    return false;
  };

  return (
    <div
      ref={anchorRef}
      onLayout={open ? syncPlacement : undefined}
      onMouseDown={() => {
        if (!open) return;
        anchorDownRef.current = true;
        queueMicrotask(() => {
          anchorDownRef.current = false;
        });
      }}
      // The trigger is as wide as its place, as in a browser, and not only as its words.
      style={{ ...floatingRootStyle(styleFor(anchorStyle, context)), alignItems: undefined }}
    >
      {trigger}
      {open && (
        <anchored
          {...(anchorPoint
            ? { position: anchorPoint, anchor: 'topLeft' as const }
            : edgeAnchorPoint
              ? { position: edgeAnchorPoint, anchor: 'topRight' as const }
              : { side: effectiveSide, align, gap: 8 })}
          offset={{ x: 0, y: 0 }}
          fit="snap"
          snapMargin={8}
          deferred
          priority={1}
          occlude={!closing && !awaitingMeasure && effectivePointerEvents !== 'none'}
          style={anchoredStyle}
        >
          <div
            ref={dialogRef}
            testId={id}
            role="dialog"
            onLayout={placementStrategy === 'flip' ? syncPlacement : undefined}
            onMouseDownOutside={(event: EventPayload) => {
              if (closing) return;
              if (anchorDownRef.current) {
                anchorDownRef.current = false;
                return;
              }
              if (isPointInTree(event.x, event.y)) return;
              onOpenChange?.(false);
            }}
            style={positionedInnerStyle}
          >
            <PopoverTreeContext.Provider value={registerDescendant}>
              <KgxLayerContent>{textScope(surfaceStyle, children, context)}</KgxLayerContent>
            </PopoverTreeContext.Provider>
          </div>
        </anchored>
      )}
    </div>
  );
}
