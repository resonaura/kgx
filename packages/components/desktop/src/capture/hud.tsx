/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostSurfacePointerEvent } from '@kgx/host';
import { colorToken, corners, insets, px, rgba, SolidMaterial } from '@kgx/ir';
import type { ModelWindow, Screen } from '@kgx/spaces';
import { Box, Glass, KgxIcon, Row, Text } from '@kgx/ui';
import type { CaptureController } from './controller.js';
import {
  applyFrameDrag,
  CaptureClickRings,
  CaptureCountdownOverlay,
  CaptureDimExterior,
  computeCrosshairRect,
  defaultPortionRect,
  hitTestCaptureWindow,
  type FrameHandle,
} from './geometry.js';
import { CaptureHudToolbar } from './toolbar.js';
import type { CaptureRect } from './types.js';
import { useTranslation } from '../locale/i18n.js';

interface DragSelectionState {
  readonly anchorX: number;
  readonly anchorY: number;
  readonly curX: number;
  readonly curY: number;
  readonly lockAxis: 'x' | 'y' | null;
  readonly rect: CaptureRect;
}

interface FrameDragState {
  readonly handle: FrameHandle;
  readonly startX: number;
  readonly startY: number;
  readonly initial: CaptureRect;
}

/**
 * Full-screen interactive Screenshot & Screen Recording overlay:
 * crosshair region selection (`Space`-move, `Shift`-axis-lock, `Alt`-center-resize), Window Capture
 * Mode (`Space` toggle, `Alt+click` omits shadow), `Shift+Cmd+5` HUD Toolbar, countdown, and click rings.
 */
export const CaptureOverlay = React.memo(function CaptureOverlay({
  controller,
  screen,
  windows,
}: {
  readonly controller: CaptureController;
  readonly screen: Screen;
  readonly windows: readonly ModelWindow[];
}): React.ReactElement | null {
  const t = useTranslation();
  const state = React.useSyncExternalStore(
    controller.subscribe,
    controller.state,
    controller.state,
  );
  const { phase, mode, options, countdownRemaining, clickRings } = state;

  const [pointer, setPointer] = React.useState({
    x: Math.round(screen.frame.width / 2),
    y: Math.round(screen.frame.height / 2),
  });
  const [crossDrag, setCrossDrag] = React.useState<DragSelectionState | null>(null);
  const crossDragRef = React.useRef<DragSelectionState | null>(null);
  const spaceHeldRef = React.useRef(false);
  const [hudOffset, setHudOffset] = React.useState({ x: 0, y: 0 });
  const hudDragRef = React.useRef<{
    readonly startX: number;
    readonly startY: number;
    readonly baseX: number;
    readonly baseY: number;
  } | null>(null);
  const frameDragRef = React.useRef<FrameDragState | null>(null);

  const selectionRect = state.selectionRect ?? defaultPortionRect(screen);
  const liveRef = React.useRef({ screen, windows, controller, phase, selectionRect });
  liveRef.current = { screen, windows, controller, phase, selectionRect };

  React.useEffect(() => {
    if (phase !== 'recording' || !options.showMouseClicks || typeof window === 'undefined')
      return undefined;
    const onDown = (ev: PointerEvent): void => {
      controller.recordMouseClick(ev.clientX - screen.frame.x, ev.clientY - screen.frame.y);
    };
    window.addEventListener('pointerdown', onDown, true);
    return () => window.removeEventListener('pointerdown', onDown, true);
  }, [phase, options.showMouseClicks, controller, screen.frame.x, screen.frame.y]);

  React.useEffect(() => {
    if (phase === 'idle' || phase === 'recording' || typeof window === 'undefined')
      return undefined;
    const onKeyDown = (ev: KeyboardEvent): void => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        crossDragRef.current = null;
        setCrossDrag(null);
        controller.cancel();
        return;
      }
      if (ev.key === ' ' || ev.code === 'Space') {
        if ((phase === 'crosshair' && !crossDragRef.current) || phase === 'window-pick') {
          ev.preventDefault();
          ev.stopPropagation();
          controller.toggleWindowPickMode();
        } else if (crossDragRef.current) {
          ev.preventDefault();
          spaceHeldRef.current = true;
        }
      }
      if (ev.key === 'Enter' && phase === 'hud') {
        ev.preventDefault();
        void controller.executeHud(selectionRect);
      }
    };
    const onKeyUp = (ev: KeyboardEvent): void => {
      if (ev.key === ' ' || ev.code === 'Space') spaceHeldRef.current = false;
    };
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
    };
  }, [phase, controller, selectionRect]);

  if (phase === 'idle') return null;
  if (phase === 'recording') return <CaptureClickRings rings={clickRings} />;
  if (phase === 'countdown') {
    return (
      <CaptureCountdownOverlay seconds={countdownRemaining} onCancel={() => controller.cancel()} />
    );
  }

  const isWindowPick =
    phase === 'window-pick' ||
    (phase === 'hud' && (mode === 'capture-window' || mode === 'record-window'));
  const isPortionHud = phase === 'hud' && (mode === 'capture-portion' || mode === 'record-portion');
  const hoveredWin =
    state.hoveredWindowId !== null
      ? windows.find((w) => w.id === state.hoveredWindowId)
      : undefined;

  const handleCrossDown = (ev: HostSurfacePointerEvent): void => {
    if (ev.button !== 0) return;
    const { screen: scr, windows: wins, controller: ctrl, phase: ph } = liveRef.current;
    const x = ev.clientX - scr.frame.x;
    const y = ev.clientY - scr.frame.y;
    setPointer({ x, y });
    if (isWindowPick) {
      const target = hitTestCaptureWindow(wins, x, y);
      if (target) void ctrl.selectWindow(target.id, target.rect, ev.altKey === true);
      return;
    }
    if (ph === 'crosshair') {
      ev.setPointerCapture();
      const next: DragSelectionState = {
        anchorX: x,
        anchorY: y,
        curX: x,
        curY: y,
        lockAxis: null,
        rect: { x, y, width: 0, height: 0 },
      };
      crossDragRef.current = next;
      setCrossDrag(next);
    }
  };

  const handleCrossMove = (ev: HostSurfacePointerEvent): void => {
    const { screen: scr, windows: wins, controller: ctrl } = liveRef.current;
    const x = ev.clientX - scr.frame.x;
    const y = ev.clientY - scr.frame.y;
    setPointer({ x, y });
    if (isWindowPick) {
      ctrl.setHoveredWindow(hitTestCaptureWindow(wins, x, y)?.id ?? null);
      return;
    }
    const cd = crossDragRef.current;
    if (!cd) return;
    const dx = x - cd.curX;
    const dy = y - cd.curY;
    if (spaceHeldRef.current) {
      const next: DragSelectionState = {
        ...cd,
        anchorX: cd.anchorX + dx,
        anchorY: cd.anchorY + dy,
        curX: x,
        curY: y,
        rect: { ...cd.rect, x: Math.round(cd.rect.x + dx), y: Math.round(cd.rect.y + dy) },
      };
      crossDragRef.current = next;
      setCrossDrag(next);
      return;
    }
    let nextX = x;
    let nextY = y;
    let lockAxis = cd.lockAxis;
    if (ev.shiftKey) {
      if (!lockAxis) lockAxis = Math.abs(x - cd.anchorX) >= Math.abs(y - cd.anchorY) ? 'x' : 'y';
      if (lockAxis === 'x') nextY = cd.curY;
      else nextX = cd.curX;
    } else {
      lockAxis = null;
    }
    const next: DragSelectionState = {
      ...cd,
      curX: nextX,
      curY: nextY,
      lockAxis,
      rect: computeCrosshairRect(cd.anchorX, cd.anchorY, nextX, nextY, ev.altKey === true),
    };
    crossDragRef.current = next;
    setCrossDrag(next);
  };

  const moveHudDrag = (clientX: number, clientY: number): void => {
    const hd = hudDragRef.current;
    if (!hd) return;
    setHudOffset({ x: hd.baseX + (clientX - hd.startX), y: hd.baseY + (clientY - hd.startY) });
  };

  const moveFrameDrag = (ev: HostSurfacePointerEvent): void => {
    const fd = frameDragRef.current;
    if (!fd) return;
    const { screen: scr, controller: ctrl } = liveRef.current;
    ctrl.setSelectionRect(
      applyFrameDrag(
        fd.initial,
        fd.handle,
        ev.clientX - fd.startX,
        ev.clientY - fd.startY,
        scr.frame.width,
        scr.frame.height,
      ),
    );
  };

  const activeRect =
    phase === 'crosshair' ? (crossDrag?.rect ?? null) : isPortionHud ? selectionRect : null;

  return (
    <Box
      role="dialog"
      ariaLabel={t('Screenshot and Screen Recording')}
      dataKind="capture-overlay"
      onPointerDownEvent={phase === 'crosshair' || isWindowPick ? handleCrossDown : undefined}
      onPointerMoveEvent={phase === 'crosshair' || isWindowPick ? handleCrossMove : undefined}
      onPointerUpEvent={() => {
        const cd = crossDragRef.current;
        if (cd) {
          crossDragRef.current = null;
          spaceHeldRef.current = false;
          setCrossDrag(null);
          void liveRef.current.controller.completeRegionCapture(cd.rect);
        }
        frameDragRef.current = null;
        hudDragRef.current = null;
      }}
      style={{
        layout: { position: 'absolute', inset: insets(0), zIndex: 7500 },
        pointerEvents: 'auto',
        cursor: phase === 'crosshair' ? 'pointer' : 'default',
      }}
    >
      {activeRect && activeRect.width > 0 && activeRect.height > 0 && (
        <CaptureDimExterior rect={activeRect} />
      )}

      {isWindowPick && hoveredWin && (
        <Box
          ariaHidden
          dataKind="capture-window-highlight"
          style={{
            layout: {
              position: 'absolute',
              inset: { left: px(hoveredWin.rect.x), top: px(hoveredWin.rect.y) },
              width: px(hoveredWin.rect.width),
              height: px(hoveredWin.rect.height),
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            },
            corners: corners(16, 'superellipse', 1.4),
            material: new SolidMaterial(colorToken('accent', 0.2)),
            border: { width: 2, style: 'solid', color: colorToken('accent') },
            pointerEvents: 'none',
          }}
        >
          <Glass paddingPx={12} radiusPx={20}>
            <Row gapPx={8} align="center">
              <KgxIcon name="image" size={20} color={colorToken('textPrimary')} />
              <Text size={13} weight={600}>
                {hoveredWin.title || hoveredWin.app}
              </Text>
            </Row>
          </Glass>
        </Box>
      )}

      {(phase === 'crosshair' || phase === 'window-pick') && (
        <Box
          ariaHidden
          style={{
            layout: {
              position: 'absolute',
              inset: {
                left: px(Math.min(screen.frame.width - 132, pointer.x + 16)),
                top: px(Math.min(screen.frame.height - 44, pointer.y + 16)),
              },
              padding: insets(4, 8),
            },
            corners: corners(8, 'round'),
            material: new SolidMaterial(rgba(16, 18, 22, 0.82)),
            pointerEvents: 'none',
          }}
        >
          <Text
            size={11}
            weight={600}
            style={{ typography: { color: rgba(255, 255, 255, 0.94), tabularNums: true } }}
          >
            {phase === 'window-pick'
              ? t('Click window · Space for area')
              : crossDrag
                ? `${crossDrag.rect.width} × ${crossDrag.rect.height}`
                : t('{x}, {y} · Space for window', {
                    x: Math.round(pointer.x),
                    y: Math.round(pointer.y),
                  })}
          </Text>
        </Box>
      )}

      {isPortionHud && (
        <Box
          dataKind="capture-selection-frame"
          onPointerDownEvent={(ev) => {
            if (ev.button !== 0) return;
            ev.stopPropagation?.();
            ev.setPointerCapture();
            frameDragRef.current = {
              handle: 'move',
              startX: ev.clientX,
              startY: ev.clientY,
              initial: liveRef.current.selectionRect,
            };
          }}
          onPointerMoveEvent={moveFrameDrag}
          onPointerUpEvent={() => {
            frameDragRef.current = null;
          }}
          style={{
            layout: {
              position: 'absolute',
              inset: { left: px(selectionRect.x), top: px(selectionRect.y) },
              width: px(selectionRect.width),
              height: px(selectionRect.height),
            },
            border: { width: 1.5, style: 'dashed', color: rgba(255, 255, 255, 0.9) },
            cursor: 'grab',
          }}
        >
          {(
            [
              ['nw', -5, -5],
              ['ne', selectionRect.width - 5, -5],
              ['sw', -5, selectionRect.height - 5],
              ['se', selectionRect.width - 5, selectionRect.height - 5],
              ['n', selectionRect.width / 2 - 5, -5],
              ['s', selectionRect.width / 2 - 5, selectionRect.height - 5],
              ['w', -5, selectionRect.height / 2 - 5],
              ['e', selectionRect.width - 5, selectionRect.height / 2 - 5],
            ] as const
          ).map(([handle, lx, ty]) => (
            <Box
              key={handle}
              onPointerDownEvent={(ev) => {
                if (ev.button !== 0) return;
                ev.stopPropagation?.();
                ev.setPointerCapture();
                frameDragRef.current = {
                  handle,
                  startX: ev.clientX,
                  startY: ev.clientY,
                  initial: liveRef.current.selectionRect,
                };
              }}
              onPointerMoveEvent={moveFrameDrag}
              onPointerUpEvent={() => {
                frameDragRef.current = null;
              }}
              style={{
                layout: {
                  position: 'absolute',
                  inset: { left: px(lx), top: px(ty) },
                  width: px(10),
                  height: px(10),
                },
                corners: corners(5, 'round'),
                material: new SolidMaterial(rgba(255, 255, 255, 0.96)),
                border: { width: 1, style: 'solid', color: rgba(0, 0, 0, 0.45) },
                cursor: 'pointer',
              }}
            />
          ))}
        </Box>
      )}

      {phase === 'hud' && (
        <CaptureHudToolbar
          controller={controller}
          state={state}
          screen={screen}
          selectionRect={selectionRect}
          hoveredWin={hoveredWin}
          offset={hudOffset}
          onStartDrag={(startX, startY) => {
            hudDragRef.current = { startX, startY, baseX: hudOffset.x, baseY: hudOffset.y };
          }}
          onMoveDrag={moveHudDrag}
          onEndDrag={() => {
            hudDragRef.current = null;
          }}
        />
      )}
    </Box>
  );
});
