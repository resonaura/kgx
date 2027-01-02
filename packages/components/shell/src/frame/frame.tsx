/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostMotionLayerHandle, HostSurfacePointerEvent } from '@kgx/host';
import {
  colorToken,
  corners,
  insets,
  pct,
  px,
  rgba,
  SolidMaterial,
  type EdgeInsets,
  type SurfaceMaterial,
} from '@kgx/ir';
import { Box, resolveWindowColors, useKgxUi, WindowRadiusContext, WindowTitleBar } from '@kgx/ui';
import { usePointerHandlers } from '../pointer.js';
import type { Edge, Rect } from '@kgx/spaces';

/** What the shell draws around the content of a window. */
export const FRAME = { title: 30, radius: 17, grip: 6 } as const;

export type GesturePhase = 'start' | 'move' | 'end' | 'cancel';

interface Gesture {
  readonly phase: GesturePhase;
  /** The person holds the key for other places to drop a window at (Alt). */
  readonly alt: boolean;
  /** Moves freely, without stops at other windows (Super). */
  readonly free: boolean;
}

export interface FrameDrag extends Gesture {
  /** Where the press began and where the pointer is, in the points that `rect` counts in. */
  readonly from: { readonly x: number; readonly y: number };
  readonly to: { readonly x: number; readonly y: number };
}

export interface FrameResize extends Gesture {
  readonly edge: Edge;
  readonly dx: number;
  readonly dy: number;
}

export interface WindowFrameProps {
  readonly title: string;
  readonly icon?: React.ReactNode;
  readonly rect: Rect;
  /**
   * Translates the window (`x` and `y`) without a render or relayout, for an owner that follows
   * the pointer with it. A `rect` at another place resets the offset to zero.
   */
  readonly mover?: React.RefObject<HostMotionLayerHandle | null>;
  readonly active: boolean;
  /** A `Mirror` shows the window by this name. */
  readonly mirrorName?: string;
  /** Fills a part of the screen. */
  readonly snapped?: boolean;
  readonly resizable?: boolean;
  /** A program that draws its own title gets no bar, only the edges to resize it by. */
  readonly bare?: boolean;
  /** Custom-shaped floating surface (e.g. Phone Mirror): omits outer 17px box, fill, border, and shadow. */
  readonly chromeless?: boolean;
  /**
   * How high the title is that a `bare` program draws itself. The window moves by it too, where
   * the program does not ask for that by itself.
   */
  readonly grip?: number;
  /** The parts of the content behind which `material` is, for a program that lets it through. */
  readonly backdrop?: readonly Rect[];
  /** Glass, a blur or a colour. */
  readonly material?: SurfaceMaterial;
  /** Over the whole screen, without a title, corners, shadow or edges. */
  readonly full?: boolean;
  /** Out of reach while hidden, minimised, or shown small behind an overlay. */
  readonly inert?: boolean;
  /** Completely covered by opaque higher-Z windows: skips painting and backdrop blur passes. */
  readonly occluded?: boolean;
  /** The layouts that the zoom button offers when the pointer rests on it. */
  readonly zoomMenu?: (close: () => void) => React.ReactNode;
  readonly children?: React.ReactNode;
  readonly onFocus: () => void;
  /** The window is moved by its title. Where it goes is for the owner of `rect` to say. */
  readonly onDrag?: (drag: FrameDrag) => void;
  readonly onResize?: (resize: FrameResize) => void;
  readonly onTitleDoublePress?: () => void;
  readonly onClose?: () => void;
  readonly onMinimize?: () => void;
  readonly onZoom?: () => void;
}

const EDGES: readonly Edge[] = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'];
const CURSORS = {
  n: 'ns-resize',
  s: 'ns-resize',
  e: 'ew-resize',
  w: 'ew-resize',
  ne: 'nesw-resize',
  sw: 'nesw-resize',
  nw: 'nwse-resize',
  se: 'nwse-resize',
} as const;
const DOUBLE_MS = 400;
const SURFACE = new SolidMaterial(colorToken('surface'));
const EMPTY_BACKDROP: readonly Rect[] = [];
const ZERO_LAYER = { x: 0, y: 0 } as const;

interface Hold {
  readonly pointerId: number;
  /** Where the window's corner is in the host's points, less its place in the shell's. */
  readonly origin: { readonly x: number; readonly y: number };
  readonly x: number;
  readonly y: number;
  last: Omit<FrameDrag, 'phase'>;
  moving: boolean;
}

/** Follows a press on the title or an edge. */
function useHold(steps: {
  readonly rect: Rect;
  /** Only what is this near to the top begins a gesture. */
  readonly reach?: number;
  readonly begin: () => void;
  readonly gesture: (drag: FrameDrag) => void;
  readonly press?: () => void;
}) {
  const held = React.useRef<Hold | null>(null);
  const drag = (hold: Hold, event: HostSurfacePointerEvent): Omit<FrameDrag, 'phase'> => ({
    from: { x: hold.x - hold.origin.x, y: hold.y - hold.origin.y },
    to: { x: event.clientX - hold.origin.x, y: event.clientY - hold.origin.y },
    alt: event.altKey === true,
    free: event.metaKey === true,
  });
  const finish = (event: HostSurfacePointerEvent | null): void => {
    const hold = held.current;
    held.current = null;
    if (!hold) return;
    if (!hold.moving) {
      if (event) steps.press?.();
    } else if (event) steps.gesture({ phase: 'end', ...drag(hold, event) });
    else steps.gesture({ phase: 'cancel', ...hold.last });
  };
  return usePointerHandlers({
    down: (event) => {
      steps.begin();
      if (event.button !== 0 || event.fromControl) return;
      const { pointerId, clientX: x, clientY: y, rect: at } = event;
      if (steps.reach !== undefined && y - at.top > steps.reach) return;
      const origin = { x: at.left - steps.rect.x, y: at.top - steps.rect.y };
      const none = { from: { x: 0, y: 0 }, to: { x: 0, y: 0 }, alt: false, free: false };
      held.current = { pointerId, origin, x, y, last: none, moving: false };
    },
    move: (event) => {
      const hold = held.current;
      if (!hold || hold.pointerId !== event.pointerId) return;
      if (!hold.moving && Math.hypot(event.clientX - hold.x, event.clientY - hold.y) < 3) return;
      event.preventDefault?.();
      event.stopPropagation?.();
      hold.last = drag(hold, event);
      if (!hold.moving) {
        event.setPointerCapture();
        hold.moving = true;
        steps.gesture({ phase: 'start', ...hold.last });
      }
      steps.gesture({ phase: 'move', ...hold.last });
    },
    up: finish,
    cancel: () => finish(null),
  });
}

const Grip = React.memo(function Grip({
  edge,
  rect,
  onFocus,
  onResize,
}: Pick<WindowFrameProps, 'rect' | 'onFocus'> & {
  readonly edge: Edge;
  readonly onResize: (resize: FrameResize) => void;
}) {
  const handlers = useHold({
    rect,
    begin: onFocus,
    gesture: ({ from, to, ...rest }) =>
      onResize({ ...rest, edge, dx: to.x - from.x, dy: to.y - from.y }),
  });
  const grip = FRAME.grip;
  const corner = edge.length === 2;
  const size = corner ? grip * 2 : grip;
  const inset: EdgeInsets = {
    ...(edge.includes('n')
      ? { top: px(-grip) }
      : edge.includes('s')
        ? { bottom: px(-grip) }
        : { top: px(grip), bottom: px(grip) }),
    ...(edge.includes('w')
      ? { left: px(-grip) }
      : edge.includes('e')
        ? { right: px(-grip) }
        : { left: px(grip), right: px(grip) }),
  };
  const lying = edge === 'n' || edge === 's';
  return (
    <Box
      ariaHidden
      dataKind="window-grip"
      dataAttrs={{ 'data-edge': edge }}
      {...handlers}
      style={{
        cursor: CURSORS[edge],
        selectNone: true,
        pointerEvents: 'auto',
        layout: {
          position: 'absolute',
          inset,
          ...(corner || !lying ? { width: px(size) } : {}),
          ...(corner || lying ? { height: px(size) } : {}),
        },
      }}
    />
  );
});

/** A window with its title and buttons, moved by the title and resized by its edges. */
export const WindowFrame = React.memo(function WindowFrame(
  props: WindowFrameProps,
): React.ReactElement {
  const { title, icon, rect, active, snapped = false, full = false, resizable = true } = props;
  const { onFocus, onDrag, onResize, onTitleDoublePress, onClose, onMinimize, onZoom, zoomMenu } =
    props;
  const { theme, viewport } = useKgxUi();
  const chromeless = props.chromeless === true && !full;
  const bare = props.bare === true || chromeless || full;
  const occluded = props.occluded === true;
  const frameBorder = resolveWindowColors(theme).windowBorder;
  const backdrop =
    occluded || props.material === undefined ? EMPTY_BACKDROP : (props.backdrop ?? EMPTY_BACKDROP);
  const pressed = React.useRef(0);
  const titleId = React.useId();
  const own = React.useRef<HostMotionLayerHandle>(null);
  const mover = props.mover ?? own;
  const { x: left, y: top } = rect;
  const placed = React.useRef({ left, top });
  React.useLayoutEffect(() => {
    if (placed.current.left === left && placed.current.top === top) return;
    placed.current = { left, top };
    mover.current?.set({ x: 0, y: 0 });
  }, [mover, left, top]);
  const titleControls = React.useMemo(
    () => ({ active, zoomed: snapped, onClose, onMinimize, onZoom, zoomMenu }),
    [active, snapped, onClose, onMinimize, onZoom, zoomMenu],
  );

  const drag = useHold({
    rect,
    reach: bare ? (full ? 0 : (props.grip ?? 0)) : undefined,
    begin: onFocus,
    gesture: (gesture) => onDrag?.(gesture),
    press: () => {
      const now = Date.now();
      const twice = now - pressed.current < DOUBLE_MS;
      pressed.current = twice ? 0 : now;
      if (twice) onTitleDoublePress?.();
    },
  });

  return (
    <Box
      role="group"
      ariaLabelledBy={bare ? undefined : titleId}
      ariaLabel={bare ? title : undefined}
      dataKind="window-frame"
      hidden={occluded}
      onPointerDown={onFocus}
      motionLayer={ZERO_LAYER}
      motionLayerRef={mover}
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px(left), top: px(top) },
          width: px(rect.width),
          height: px(rect.height),
        },
        pointerEvents: props.inert || occluded || chromeless ? 'none' : 'auto',
      }}
    >
      <Box
        mirrorName={props.mirrorName}
        style={{
          layout: {
            width: pct(100),
            height: pct(100),
            display: 'flex',
            direction: 'column',
            overflow: chromeless ? 'visible' : 'hidden',
          },
          corners: full || chromeless ? corners(0) : corners(FRAME.radius, 'superellipse', 1.4),
          // With a ground of its own the window would hide what the program wants to be seen.
          ...(backdrop.length === 0 && !chromeless ? { material: SURFACE } : {}),
          ...(full || occluded || chromeless
            ? {}
            : {
                border: { width: 0.5, style: 'solid', color: frameBorder },
                shadows: [
                  {
                    offsetX: 0,
                    offsetY: active ? 14 : 6,
                    blurRadius: active ? 40 : 20,
                    color: rgba(0, 0, 0, active ? 0.28 : 0.16),
                  },
                ],
              }),
        }}
      >
        {!bare && (
          <Box
            {...drag}
            dataKind="window-title"
            style={{
              layout: { flexShrink: 0 },
              selectNone: true,
              ...(full
                ? {}
                : {
                    corners: {
                      topLeft: FRAME.radius,
                      topRight: FRAME.radius,
                      bottomLeft: 0,
                      bottomRight: 0,
                      shape: 'superellipse' as const,
                      exponent: 1.4,
                    },
                  }),
              ...(backdrop.length === 0 ? {} : { material: SURFACE }),
              ...(active ? {} : { opacity: 0.6 }),
            }}
          >
            <WindowTitleBar
              title={title}
              titleId={titleId}
              icon={icon}
              controls={titleControls}
              style={{
                layout: { height: px(FRAME.title), padding: insets(0, 12) },
                typography: { size: 13 },
              }}
            />
          </Box>
        )}
        <Box
          {...(bare ? drag : {})}
          style={{
            layout: {
              position: 'relative',
              flexGrow: 1,
              minHeight: px(0),
              overflow: chromeless ? 'visible' : 'hidden',
            },
          }}
        >
          {backdrop.map((part) => {
            const touchesLeft = part.x <= 0.5;
            const touchesTop = part.y <= 0.5;
            const touchesRight = part.x + part.width >= rect.width - 0.5;
            const touchesBottom = part.y + part.height >= rect.height - 0.5;
            let cr: {
              readonly topLeft: number;
              readonly topRight: number;
              readonly bottomRight: number;
              readonly bottomLeft: number;
            };
            if (chromeless) {
              const phoneMin = touchesTop
                ? Math.min(Math.max(120, part.width - 10), Math.max(120, part.height - 43))
                : Math.min(part.width, part.height);
              const phoneR = Math.max(24, Math.round(phoneMin * 0.148));
              cr = touchesTop
                ? { topLeft: 24, topRight: 24, bottomRight: phoneR + 5, bottomLeft: phoneR + 5 }
                : { topLeft: phoneR, topRight: phoneR, bottomRight: phoneR, bottomLeft: phoneR };
            } else {
              const r = full ? 0 : FRAME.radius;
              cr = {
                topLeft: touchesLeft && touchesTop ? r : 0,
                topRight: touchesRight && touchesTop ? r : 0,
                bottomRight: touchesRight && touchesBottom ? r : 0,
                bottomLeft: touchesLeft && touchesBottom ? r : 0,
              };
            }
            const hasCorners =
              cr.topLeft > 0 || cr.topRight > 0 || cr.bottomRight > 0 || cr.bottomLeft > 0;
            return (
              <Box
                key={chromeless ? 'sleeve' : `${part.x} ${part.y}`}
                ariaHidden
                dataKind="window-backdrop"
                style={{
                  layout: {
                    position: 'absolute',
                    inset: {
                      left: px(part.x),
                      top: px(part.y),
                      ...(touchesRight ? { right: px(0) } : {}),
                      ...(touchesBottom ? { bottom: px(0) } : {}),
                    },
                    ...(touchesRight ? {} : { width: px(part.width) }),
                    ...(touchesBottom ? {} : { height: px(part.height) }),
                    zIndex: 0,
                  },
                  ...(hasCorners
                    ? {
                        corners: {
                          ...cr,
                          shape: 'superellipse' as const,
                          exponent: chromeless ? 1.5 : 1.4,
                        },
                      }
                    : {}),
                  ...(chromeless && !full && !occluded
                    ? {
                        shadows: [
                          {
                            offsetX: 0,
                            offsetY: active ? 16 : 8,
                            blurRadius: active ? 38 : 22,
                            color: rgba(0, 0, 0, active ? 0.34 : 0.2),
                          },
                        ],
                      }
                    : {}),
                  material: props.material,
                  pointerEvents: 'none',
                }}
              >
                {active &&
                  !viewport.reducedMotion &&
                  !viewport.reducedTransparency &&
                  (props.material?.kind === 'backdrop' ||
                    props.material?.kind === 'shader' ||
                    props.material?.kind === 'blur') && (
                    <Box
                      dataKind="window-material-reveal"
                      ariaHidden
                      motion={{
                        initial: { opacity: 0.78 },
                        animate: { opacity: 0 },
                        durationMs: 165,
                        ease: 'easeOut',
                      }}
                      style={{
                        layout: { position: 'absolute', inset: insets(0) },
                        pointerEvents: 'none',
                        ...(hasCorners
                          ? {
                              corners: {
                                ...cr,
                                shape: 'superellipse' as const,
                                exponent: chromeless ? 1.5 : 1.4,
                              },
                            }
                          : {}),
                        material: new SolidMaterial(colorToken('surfaceElevated')),
                      }}
                    />
                  )}
              </Box>
            );
          })}
          <Box
            style={{
              layout: {
                position: 'relative',
                flexGrow: 1,
                minHeight: px(0),
                width: pct(100),
                height: pct(100),
                zIndex: 1,
              },
            }}
          >
            <WindowRadiusContext.Provider value={full ? 0 : FRAME.radius}>
              {props.children}
            </WindowRadiusContext.Provider>
          </Box>
        </Box>
      </Box>
      {resizable &&
        !full &&
        !occluded &&
        onResize !== undefined &&
        EDGES.map((edge) => (
          <Grip key={edge} edge={edge} rect={rect} onFocus={onFocus} onResize={onResize} />
        ))}
    </Box>
  );
});
