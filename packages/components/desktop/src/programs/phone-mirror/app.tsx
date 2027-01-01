/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import type { HostSurfacePointerEvent } from '@kgx/host';
import { Box, Canvas, Pressable, Row, Stack, Text, useKgxUi } from '@kgx/ui';
import { useTranslation } from '../../locale/i18n.js';
import { useWindowMaterial } from '../../view/material.js';
import type { ProgramWindow } from '../host.js';
import { MirrorBleHint, MirrorNotePill, SLEEVE_PAD, STREAM_BEZEL, TOP_REVEAL } from './aura.js';
import { MirrorSettingsSheet, RevealTopBar } from './overlay.js';
import {
  LANDSCAPE_WINDOW,
  mapViewportToDevice,
  PhoneMirrorSession,
  PORTRAIT_WINDOW,
} from './session.js';
import { phoneRegion } from './geometry.js';
import { PhoneMirrorIdleView } from './setup.js';

const REVEAL_EASE = [0.22, 1, 0.36, 1] as const;
const RETRACT_EASE = [0.32, 0.72, 0, 1] as const;

/**
 * Native macOS-style Phone Mirror floating window:
 * - True iPhone 19.5:9 floating silhouette backed by system Vibrancy (compositor backdrop on
 *   YuzuOS Wayland, `useWindowMaterial('vibrancy')` in browser).
 * - Hovering near the top smoothly unfolds the Vibrancy housing upward above the phone body
 *   (phone viewport stays anchored) revealing traffic lights + Home Grid & App Switcher.
 * - Switches seamlessly to an obsidian OLED screen bezel when a live video stream is active.
 */
export function PhoneMirrorApp({
  window,
  session,
}: {
  readonly window: ProgramWindow;
  readonly session: PhoneMirrorSession;
}): React.ReactElement {
  const t = useTranslation();
  const { viewport } = useKgxUi();
  const vibrancy = useWindowMaterial('vibrancy');
  const reduced = viewport.reducedMotion;
  const state = React.useSyncExternalStore(
    (cb) => session.subscribe(cb),
    () => session.state(),
    () => session.state(),
  );
  const ui = React.useSyncExternalStore(session.ui.subscribe, session.ui.state, session.ui.state);
  const [tick, setTick] = React.useState(0);
  const draggingRef = React.useRef(false);
  const lastRectRef = React.useRef({ left: 0, top: 0, width: 0, height: 0 });
  const lastOrientationRef = React.useRef(state.orientation);

  React.useEffect(() => {
    if (lastOrientationRef.current === state.orientation) return;
    lastOrientationRef.current = state.orientation;
    const next = state.orientation === 'landscape' ? LANDSCAPE_WINDOW : PORTRAIT_WINDOW;
    window.resize?.(next);
  }, [state.orientation, window]);

  const hasLivePainter = Boolean(session.provider.drawFrame);

  // Only tick a live repaint loop when an active frame painter is actually streaming.
  React.useEffect(() => {
    if (state.phase !== 'streaming' || !hasLivePainter) return undefined;
    let raf = 0;
    let active = true;
    const interval = reduced ? 1000 : 33;
    let last = 0;
    const loop = (now: number): void => {
      if (!active) return;
      if (now - last >= interval) {
        last = now;
        setTick((n) => (n + 1) & 0xffff);
      }
      if (typeof requestAnimationFrame === 'function') raf = requestAnimationFrame(loop);
    };
    if (typeof requestAnimationFrame === 'function') raf = requestAnimationFrame(loop);
    return () => {
      active = false;
      if (raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf);
    };
  }, [state.phase, hasLivePainter, reduced]);

  const portrait = state.orientation === 'portrait';
  const streaming = state.phase === 'streaming';
  const liveVideo = streaming && hasLivePainter;
  const chromeRevealed = ui.hoveredTop || ui.settingsOpen;

  const phoneW = Math.max(120, Math.round(window.width - SLEEVE_PAD * 2));
  const phoneH = Math.max(120, Math.round(window.height - TOP_REVEAL - SLEEVE_PAD));
  const bezelPad = liveVideo ? STREAM_BEZEL : 0;
  const screenW = Math.max(100, phoneW - bezelPad * 2);
  const screenH = Math.max(100, phoneH - bezelPad * 2);
  const outerR = Math.max(24, Math.round(Math.min(phoneW, phoneH) * (portrait ? 0.148 : 0.135)));
  const screenR = Math.max(14, outerR - bezelPad);

  // Tell the Wayland compositor the exact Vibrancy blur silhouette behind this transparent window.
  const { backdrop, width: winW, height: winH } = window;
  React.useLayoutEffect(() => {
    backdrop?.([phoneRegion(winW, winH, chromeRevealed)], 'vibrancy');
  }, [backdrop, winW, winH, chromeRevealed]);

  const compositorBacked = backdrop !== undefined && !viewport.reducedTransparency;

  // Exact collapsed scale tucking the housing sleeve behind the anchored phone silhouette.
  const collapsedScaleX = Math.max(0.85, phoneW / Math.max(1, window.width));
  const collapsedScaleY = Math.max(0.75, phoneH / Math.max(1, window.height));

  const coordsOf = (ev: Pick<HostSurfacePointerEvent, 'clientX' | 'clientY' | 'rect'>) => {
    lastRectRef.current = ev.rect;
    return mapViewportToDevice(
      ev.clientX - ev.rect.left,
      ev.clientY - ev.rect.top,
      ev.rect.width || screenW,
      ev.rect.height || screenH,
    );
  };

  const onDraw = React.useCallback(
    (ctx: CanvasRenderingContext2D, size: { readonly width: number; readonly height: number }) => {
      void tick;
      session.provider.drawFrame?.(ctx, size.width, size.height, Date.now());
    },
    [session.provider, tick],
  );

  const noteText = ui.lastShortcutNote
    ? t(ui.lastShortcutNote as 'mirrorCopied' | 'mirrorPasted')
    : '';

  return (
    <Box
      dataKind="phone-mirror"
      role="application"
      ariaLabel={t('Phone Mirror')}
      tabIndex={0}
      onKeyDown={(event) => {
        if (session.handleKeyDown(event)) event.preventDefault();
      }}
      style={{
        layout: {
          position: 'relative',
          width: pct(100),
          height: pct(100),
          overflow: 'visible',
        },
        material: new SolidMaterial(transparentColor),
        pointerEvents: chromeRevealed ? 'auto' : 'none',
      }}
    >
      {/* Layer 1: Unified Vibrancy housing — hugs the phone at rest, unfolds upward on top hover */}
      <Box
        ariaHidden
        dataKind="phone-mirror-sleeve"
        motion={{
          initial: {
            opacity: liveVideo ? 0 : 1,
            scaleX: collapsedScaleX,
            scaleY: collapsedScaleY,
            y: -SLEEVE_PAD,
          },
          animate: chromeRevealed
            ? { opacity: 1, scaleX: 1, scaleY: 1, y: 0 }
            : {
                opacity: liveVideo ? 0 : 1,
                scaleX: collapsedScaleX,
                scaleY: collapsedScaleY,
                y: -SLEEVE_PAD,
              },
          durationMs: reduced ? 0 : chromeRevealed ? 250 : 210,
          ease: chromeRevealed ? REVEAL_EASE : RETRACT_EASE,
          originX: 0.5,
          originY: 1,
        }}
        style={{
          layout: {
            position: 'absolute',
            inset: insets(0),
            zIndex: 1,
          },
          corners: chromeRevealed
            ? {
                topLeft: 24,
                topRight: 24,
                bottomLeft: outerR + SLEEVE_PAD,
                bottomRight: outerR + SLEEVE_PAD,
                shape: 'superellipse',
                exponent: 1.5,
              }
            : corners(outerR, 'superellipse', 1.5),
          material: compositorBacked
            ? new SolidMaterial(colorToken('surfaceElevated', 0.16))
            : vibrancy,
          border: {
            width: 0.75,
            style: 'solid',
            color: colorToken('materialEdge'),
          },
          ...(compositorBacked
            ? {}
            : {
                shadows: [
                  { offsetX: 0, offsetY: 16, blurRadius: 38, color: colorToken('shadow', 0.34) },
                ],
              }),
          pointerEvents: chromeRevealed ? 'auto' : 'none',
        }}
      />

      {/* Layer 2: Anchored floating phone body (never shifts when top bar reveals) */}
      <Box
        dataKind="phone-mirror-body"
        onPointerMoveEvent={(ev) => {
          lastRectRef.current = {
            left: ev.rect.left + bezelPad,
            top: ev.rect.top + bezelPad,
            width: Math.max(1, ev.rect.width - bezelPad * 2),
            height: Math.max(1, ev.rect.height - bezelPad * 2),
          };
          const fromTop = ev.clientY - ev.rect.top;
          const fromBottom = ev.rect.top + ev.rect.height - ev.clientY;
          if (fromTop <= 54) session.setHoveredTop(true);
          else if (!ui.settingsOpen) session.setHoveredTop(false);
          session.setHoveredBottom(streaming && fromBottom <= 26);
        }}
        onPointerLeave={() => {
          session.setHoveredTop(false);
          session.setHoveredBottom(false);
        }}
        style={{
          layout: {
            position: 'absolute',
            inset: {
              top: px(TOP_REVEAL),
              left: px(SLEEVE_PAD),
              right: px(SLEEVE_PAD),
              bottom: px(SLEEVE_PAD),
            },
            padding: insets(bezelPad),
            overflow: 'hidden',
            zIndex: 2,
          },
          corners: corners(outerR, 'superellipse', 1.5),
          material: new SolidMaterial(liveVideo ? colorToken('shadow', 1) : transparentColor),
          ...(liveVideo || chromeRevealed
            ? {
                border: {
                  width: 0.75,
                  style: 'solid',
                  color: liveVideo
                    ? colorToken('infoForeground', 0.16)
                    : colorToken('materialEdge'),
                },
              }
            : {}),
          ...(liveVideo && !chromeRevealed && !compositorBacked
            ? {
                shadows: [
                  { offsetX: 0, offsetY: 16, blurRadius: 38, color: colorToken('shadow', 0.42) },
                ],
              }
            : {}),
          pointerEvents: 'auto',
        }}
      >
        {/* Recessed phone viewport */}
        <Box
          dataKind="phone-mirror-screen"
          style={{
            layout: {
              position: 'relative',
              width: pct(100),
              height: pct(100),
              overflow: 'hidden',
            },
            corners: corners(screenR, 'superellipse', 1.5),
            material: new SolidMaterial(liveVideo ? colorToken('shadow', 1) : transparentColor),
          }}
        >
          {streaming ? (
            <Box
              role="img"
              ariaLabel={`${state.activeDevice?.name ?? t('Phone Mirror')}`}
              onPointerDownEvent={(ev) => {
                if (ev.button !== 0) return;
                ev.setPointerCapture();
                draggingRef.current = true;
                const { x, y } = coordsOf(ev);
                void session.pointerDown(x, y, ev.pointerId);
              }}
              onPointerMoveEvent={(ev) => {
                if (!draggingRef.current) return;
                const { x, y } = coordsOf(ev);
                void session.pointerMove(x, y, ev.pointerId);
              }}
              onPointerUpEvent={(ev) => {
                if (!draggingRef.current) return;
                draggingRef.current = false;
                ev.releasePointerCapture();
                const { x, y } = coordsOf(ev);
                void session.pointerUp(x, y, ev.pointerId);
              }}
              onPointerCancel={() => {
                draggingRef.current = false;
              }}
              onWheelEvent={(ev) => {
                ev.preventDefault();
                ev.stopPropagation?.();
                const rect = lastRectRef.current;
                const pt =
                  rect.width > 0 && rect.height > 0
                    ? mapViewportToDevice(
                        ev.clientX - rect.left,
                        ev.clientY - rect.top,
                        rect.width,
                        rect.height,
                      )
                    : { x: 0.5, y: 0.5 };
                if (ev.zooms) {
                  void session.pinch(pt.x, pt.y, Math.exp(-ev.deltaY * 0.01));
                } else {
                  void session.scroll(pt.x, pt.y, ev.deltaX, ev.deltaY, true);
                }
              }}
              style={{
                layout: { position: 'absolute', inset: insets(0), overflow: 'hidden' },
                cursor: 'default',
              }}
            >
              {hasLivePainter ? (
                <Canvas width={screenW} height={screenH} onDraw={onDraw} />
              ) : (
                <Box
                  style={{
                    layout: { position: 'relative', width: pct(100), height: pct(100) },
                    material: new SolidMaterial(transparentColor),
                  }}
                >
                  <Stack
                    align="center"
                    justify="center"
                    gapPx={6}
                    style={{
                      layout: { position: 'absolute', inset: insets(0, 20) },
                      pointerEvents: 'none',
                    }}
                  >
                    <Text
                      size={14}
                      weight={500}
                      style={{ typography: { color: colorToken('textSecondary') } }}
                    >
                      {t('mirrorWaitingVideo')}
                    </Text>
                    <Text
                      size={21}
                      weight={700}
                      style={{
                        typography: {
                          color: colorToken('textPrimary'),
                          align: 'center',
                          letterSpacing: -0.02,
                        },
                      }}
                    >
                      {state.activeDevice?.name ?? t('Phone Mirror')}
                    </Text>
                  </Stack>
                </Box>
              )}

              {/* Subtle macOS bottom Home-bar hover hotspot */}
              <Row
                justify="center"
                motion={{
                  initial: { opacity: 0 },
                  animate: { opacity: ui.hoveredBottom ? 1 : 0 },
                  durationMs: reduced ? 0 : 180,
                  ease: REVEAL_EASE,
                }}
                style={{
                  layout: {
                    position: 'absolute',
                    inset: { left: px(0), right: px(0), bottom: px(6) },
                    zIndex: 8,
                  },
                  pointerEvents: ui.hoveredBottom ? 'auto' : 'none',
                }}
              >
                <Pressable
                  ariaLabel={`${t('mirrorHome')} (⌘1)`}
                  onActivate={() => void session.hardware('home')}
                  style={{
                    layout: { padding: insets(6, 16) },
                    corners: corners(99, 'round'),
                    material: new SolidMaterial(transparentColor),
                  }}
                >
                  <Box
                    style={{
                      layout: { width: px(108), height: px(4) },
                      corners: corners(2, 'round'),
                      material: new SolidMaterial(
                        liveVideo
                          ? colorToken('infoForeground', 0.72)
                          : colorToken('textPrimary', 0.45),
                      ),
                    }}
                  />
                </Pressable>
              </Row>
            </Box>
          ) : (
            <PhoneMirrorIdleView session={session} state={state} width={screenW} height={screenH} />
          )}

          {/* Subtle BLE HID AssistiveTouch pairing hint (Tier 2 fallback) */}
          {streaming && state.bleHidAdvertising && !state.bleHidConnected && (
            <MirrorBleHint
              text={t('mirrorBleBanner', { name: state.airplayName })}
              reduced={reduced}
            />
          )}

          {/* Animated Shared Clipboard / shortcut feedback pill */}
          {noteText !== '' && <MirrorNotePill text={noteText} reduced={reduced} />}

          <MirrorSettingsSheet open={ui.settingsOpen} session={session} state={state} />
        </Box>
      </Box>

      {/* Layer 3: Hover-revealed macOS top header bar sitting cleanly in the unfolded sleeve */}
      <RevealTopBar
        window={window}
        session={session}
        state={state}
        visible={chromeRevealed}
        settingsOpen={ui.settingsOpen}
      />
    </Box>
  );
}
