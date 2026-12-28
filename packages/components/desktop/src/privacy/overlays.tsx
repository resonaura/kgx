/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, px, rgba } from '@kgx/ir';
import { BAR, LivePreview } from '@kgx/shell';
import { Box } from '@kgx/ui';
import { useShell } from '../view/context.js';
import { PermissionPromptOverlay } from './prompt.js';
import { EdgeLight } from './edge-light.js';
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

/** Edge Light of the program that has the camera. It costs nothing while it is off. */
export const EdgeLightOverlay = React.memo(function EdgeLightOverlay(): React.ReactElement {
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
  const last = React.useRef(DEFAULT_CAMERA_EFFECTS);
  const active = media.active.find((session) => session.kind === 'camera');
  const effects = active ? cam.effectsByClient[active.client] : undefined;
  // It fades out with the look that it had, also when the camera is what went away.
  if (effects?.edgeLight) last.current = effects;
  return (
    <EdgeLight
      on={Boolean(effects?.edgeLight)}
      brightness={last.current.edgeLightBrightness}
      temperature={last.current.edgeLightTemperature}
      top={BAR.height}
    />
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
    const attach = React.useCallback(
      (canvas: HTMLCanvasElement) =>
        cameraFx?.attachPresenterPreview?.(canvas, 'bubble') ?? (() => undefined),
      [cameraFx],
    );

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
        <LivePreview attach={attach} width={BUBBLE_SIZE * 2} height={BUBBLE_SIZE * 2} />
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
