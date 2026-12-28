/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, rgba, SolidMaterial } from '@kgx/ir';
import { Box } from '@kgx/ui';
import { useShell } from '../view/context.js';
import { PermissionPromptOverlay } from './prompt.js';
import { edgeLightPointerAttenuation, edgeLightRgb } from './camfx-math.js';
import {
  DEFAULT_CAMERA_EFFECTS,
  DEFAULT_PRESENTER_OVERLAY,
  type CameraFxState,
  type MediaPrivacyState,
} from './media-types.js';
import { useTranslation } from '../locale/i18n.js';

const EMPTY_MEDIA: MediaPrivacyState = { active: [], recent: [], cameraAvailable: false };
const EMPTY_CAM: CameraFxState = {
  available: false,
  processing: false,
  onnxReady: false,
  activeDeviceName: '',
  effectsByClient: {},
  presenter: DEFAULT_PRESENTER_OVERLAY,
  reactions: [],
  customBackgrounds: [],
};
const NOOP_SUB = (): (() => void) => () => undefined;
const READ_MEDIA = (): MediaPrivacyState => EMPTY_MEDIA;
const READ_CAM = (): CameraFxState => EMPTY_CAM;

/**
 * macOS 26 style compositor-level Edge Light overlay (`zIndex: 7500`, `pointerEvents: 'none'`):
 * - Renders a soft luminous inner border around the monitor's edges to illuminate the user's face
 * - Respects Brightness & Color Temperature (Warm 2700K <-> Cool 6500K)
 * - Smoothly fades/recedes locally around the mouse pointer so edge UI is never obscured
 * - Zero overhead when Edge Light is OFF or no camera is active
 */
export const EdgeLightOverlay = React.memo(function EdgeLightOverlay(): React.ReactElement | null {
  const { mediaPrivacy, cameraFx } = useShell().ports;
  const media = React.useSyncExternalStore(
    mediaPrivacy ? mediaPrivacy.subscribe : NOOP_SUB,
    mediaPrivacy ? mediaPrivacy.state : READ_MEDIA,
    mediaPrivacy ? mediaPrivacy.state : READ_MEDIA,
  );
  const cam = React.useSyncExternalStore(
    cameraFx ? cameraFx.subscribe : NOOP_SUB,
    cameraFx ? cameraFx.state : READ_CAM,
    cameraFx ? cameraFx.state : READ_CAM,
  );

  const activeCam = media.active.find((s) => s.kind === 'camera');
  const fx = activeCam ? (cam.effectsByClient[activeCam.client] ?? DEFAULT_CAMERA_EFFECTS) : null;
  const enabled = Boolean(fx?.edgeLight);

  const [cursor, setCursor] = React.useState<{ readonly x: number; readonly y: number }>({
    x: -9999,
    y: -9999,
  });

  React.useEffect(() => {
    if (!enabled || typeof window === 'undefined') return undefined;
    const onMove = (e: PointerEvent): void => {
      setCursor({ x: e.clientX, y: e.clientY });
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, [enabled]);

  if (!enabled || !fx) return null;

  const [r, g, b] = edgeLightRgb(fx.edgeLightTemperature);
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1440;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 900;

  // Attenuate each edge strip locally when the pointer approaches that edge.
  const topFade = edgeLightPointerAttenuation(cursor.x, 12, cursor.x, cursor.y, 175);
  const bottomFade = edgeLightPointerAttenuation(cursor.x, vh - 12, cursor.x, cursor.y, 175);
  const leftFade = edgeLightPointerAttenuation(12, cursor.y, cursor.x, cursor.y, 175);
  const rightFade = edgeLightPointerAttenuation(vw - 12, cursor.y, cursor.x, cursor.y, 175);

  const baseAlpha = Math.max(0.1, Math.min(0.88, fx.edgeLightBrightness * 0.78));
  const thickness = Math.round(28 + fx.edgeLightBrightness * 22);

  return (
    <Box
      ariaHidden
      dataKind="edge-light-overlay"
      style={{
        layout: {
          position: 'absolute',
          inset: insets(0),
          zIndex: 7500,
          overflow: 'hidden',
        },
        pointerEvents: 'none',
      }}
    >
      {/* Top luminous band */}
      <Box
        style={{
          layout: {
            position: 'absolute',
            inset: { top: px(0), left: px(0), right: px(0) },
            height: px(thickness),
          },
          material: new SolidMaterial(rgba(r, g, b, baseAlpha * topFade)),
          blur: 22,
        }}
      />
      {/* Bottom luminous band */}
      <Box
        style={{
          layout: {
            position: 'absolute',
            inset: { bottom: px(0), left: px(0), right: px(0) },
            height: px(thickness),
          },
          material: new SolidMaterial(rgba(r, g, b, baseAlpha * bottomFade)),
          blur: 22,
        }}
      />
      {/* Left luminous band */}
      <Box
        style={{
          layout: {
            position: 'absolute',
            inset: { top: px(0), bottom: px(0), left: px(0) },
            width: px(thickness),
          },
          material: new SolidMaterial(rgba(r, g, b, baseAlpha * leftFade)),
          blur: 22,
        }}
      />
      {/* Right luminous band */}
      <Box
        style={{
          layout: {
            position: 'absolute',
            inset: { top: px(0), bottom: px(0), right: px(0) },
            width: px(thickness),
          },
          material: new SolidMaterial(rgba(r, g, b, baseAlpha * rightFade)),
          blur: 22,
        }}
      />
    </Box>
  );
});

const BUBBLE_SIZE = 156;

/**
 * Draggable circular Presenter Overlay (`Small` mode) floating on the desktop (`zIndex: 7000`)
 * while Screen Sharing is active. Respects active Portrait/Studio Light effects.
 */
export const PresenterBubbleOverlay = React.memo(
  function PresenterBubbleOverlay(): React.ReactElement | null {
    const { mediaPrivacy, cameraFx } = useShell().ports;
    const t = useTranslation();
    const media = React.useSyncExternalStore(
      mediaPrivacy ? mediaPrivacy.subscribe : NOOP_SUB,
      mediaPrivacy ? mediaPrivacy.state : READ_MEDIA,
      mediaPrivacy ? mediaPrivacy.state : READ_MEDIA,
    );
    const cam = React.useSyncExternalStore(
      cameraFx ? cameraFx.subscribe : NOOP_SUB,
      cameraFx ? cameraFx.state : READ_CAM,
      cameraFx ? cameraFx.state : READ_CAM,
    );

    const screenActive = media.active.some((s) => s.kind === 'screen');
    const shown = screenActive && cam.presenter.mode === 'small';
    const canvasHostRef = React.useRef<unknown>(null);

    React.useEffect(() => {
      if (!shown || !cameraFx?.attachPresenterPreview || typeof document === 'undefined') {
        return undefined;
      }
      const host = canvasHostRef.current;
      if (!(host instanceof HTMLElement)) return undefined;
      const canvas = document.createElement('canvas');
      canvas.width = BUBBLE_SIZE * 2;
      canvas.height = BUBBLE_SIZE * 2;
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      canvas.style.display = 'block';
      canvas.style.borderRadius = '50%';
      host.replaceChildren(canvas);
      const detach = cameraFx.attachPresenterPreview(canvas, 'bubble');
      return () => {
        detach();
        canvas.remove();
      };
    }, [cameraFx, shown]);

    if (!shown || !cameraFx) return null;

    const vw = typeof window !== 'undefined' ? window.innerWidth : 1440;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 900;
    const left = Math.max(
      16,
      Math.min(vw - BUBBLE_SIZE - 16, cam.presenter.bubbleX * vw - BUBBLE_SIZE / 2),
    );
    const top = Math.max(
      40,
      Math.min(vh - BUBBLE_SIZE - 16, cam.presenter.bubbleY * vh - BUBBLE_SIZE / 2),
    );

    const startDrag = (event: { readonly clientX: number; readonly clientY: number }): void => {
      if (typeof window === 'undefined') return;
      const startX = event.clientX;
      const startY = event.clientY;
      const baseLeft = left;
      const baseTop = top;
      const onMove = (ev: PointerEvent): void => {
        const nextLeft = Math.max(
          16,
          Math.min(vw - BUBBLE_SIZE - 16, baseLeft + (ev.clientX - startX)),
        );
        const nextTop = Math.max(
          40,
          Math.min(vh - BUBBLE_SIZE - 16, baseTop + (ev.clientY - startY)),
        );
        cameraFx.setPresenter({
          bubbleX: (nextLeft + BUBBLE_SIZE / 2) / vw,
          bubbleY: (nextTop + BUBBLE_SIZE / 2) / vh,
        });
      };
      const onUp = (): void => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    };

    return (
      <Box
        role="region"
        ariaLabel={t('Presenter Overlay Bubble')}
        dataKind="presenter-bubble-overlay"
        onPointerDownEvent={startDrag}
        style={{
          layout: {
            position: 'absolute',
            inset: { left: px(Math.round(left)), top: px(Math.round(top)) },
            width: px(BUBBLE_SIZE),
            height: px(BUBBLE_SIZE),
            zIndex: 7000,
            overflow: 'hidden',
          },
          corners: corners(BUBBLE_SIZE / 2, 'round'),
          border: { width: 2.5, style: 'solid', color: colorToken('accentForeground') },
          shadows: [
            {
              offsetX: 0,
              offsetY: 14,
              blurRadius: 36,
              spreadRadius: 0,
              color: rgba(0, 0, 0, 0.45),
            },
          ],
          cursor: 'grab',
          pointerEvents: 'auto',
        }}
      >
        <Box
          boxRef={canvasHostRef}
          style={{ layout: { position: 'absolute', inset: insets(0) }, pointerEvents: 'none' }}
        />
      </Box>
    );
  },
);

/** Mounts compositor/shell Edge Light, Presenter Overlay Small Bubble, and TCC Permission Prompt. */
export const DesktopPrivacyOverlays = React.memo(
  function DesktopPrivacyOverlays(): React.ReactElement {
    return (
      <>
        <EdgeLightOverlay />
        <PresenterBubbleOverlay />
        <PermissionPromptOverlay />
      </>
    );
  },
);
