/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { BackdropMaterial, corners, insets, pct, px, rgba, SolidMaterial } from '@kgx/ir';
import { useKgxUi, Box, KgxIcon, Pressable, Row, Slider, Stack, Text } from '@kgx/ui';
import { formatDuration } from '../../media/types.js';
import { useTranslation } from '../../../locale/i18n.js';
import type { ViewerSession, ViewerState } from '../session.js';

const ink = rgba(250, 251, 255);
const muted = rgba(228, 234, 246, 0.8);
const solid = new SolidMaterial(rgba(24, 26, 30));
const surface = new BackdropMaterial(
  {
    blurRadius: 20,
    saturation: 1.35,
    vibrancy: 'regular',
    tintColor: rgba(20, 21, 24),
    tintOpacity: 0.65,
  },
  { fallbackColor: rgba(25, 26, 29, 0.94) },
);

const pauseIcon = {
  width: 24,
  height: 24,
  body: '<path fill="currentColor" d="M5 3Q4 3 4 4v16q0 1 1 1h4q1 0 1-1V4q0-1-1-1ZM15 3q-1 0-1 1v16q0 1 1 1h4q1 0 1-1V4q0-1-1-1Z"/>',
};
const playIcon = {
  width: 24,
  height: 24,
  body: '<path fill="currentColor" d="M5 4.4Q5 1.5 7.6 3L21 10.5Q23.5 12 21 13.5L7.6 21Q5 22.5 5 19.6Z"/>',
};
function Skip({ forward = false }: { readonly forward?: boolean }) {
  return (
    <Box
      style={{
        layout: {
          display: 'flex',
          width: px(26),
          height: px(26),
          alignItems: 'center',
          justifyContent: 'center',
        },
      }}
    >
      <Box style={{ layout: { position: 'absolute', inset: insets(0) } }}>
        <KgxIcon
          size={26}
          color={ink}
          icon={{
            width: 28,
            height: 28,
            body: forward
              ? '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M20 7a10 10 0 1 1-7-2M18 1l4 6-7 1"/>'
              : '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M8 7a10 10 0 1 0 7-2M10 1 6 7l7 1"/>',
          }}
        />
      </Box>
      <Text
        size={10}
        weight={600}
        style={{ layout: { margin: insets(2, 0, 0, 0) }, typography: { color: ink } }}
      >
        10
      </Text>
    </Box>
  );
}
const speeds = [0.5, 1, 1.5, 2];

export function Player({
  session,
  state,
  width,
  seek,
}: {
  readonly session: ViewerSession;
  readonly state: ViewerState;
  readonly width: number;
  readonly seek: (time: number) => void;
}) {
  const t = useTranslation();
  const { viewport } = useKgxUi();
  const compact = width < 440;
  const size = Math.min(568, Math.max(0, width - (compact ? 12 : 36)));
  const { duration, time, playing, rate, muted: silent, volume } = state;
  const jump = (by: number): void => seek(Math.max(0, Math.min(duration, time + by)));
  const small = {
    layout: {
      alignItems: 'center' as const,
      justifyContent: 'center' as const,
      height: px(30),
      minWidth: px(30),
      padding: insets(0, 6),
    },
    corners: corners(15, 'round'),
    states: { hover: { material: new SolidMaterial(rgba(255, 255, 255, 0.14)) } },
  };
  return (
    <Row
      justify="center"
      style={{
        layout: { position: 'absolute', inset: { left: px(0), right: px(0), bottom: px(10) } },
        pointerEvents: 'none',
      }}
    >
      <Stack
        dataKind="video-controls"
        gapPx={2}
        align="stretch"
        style={{
          layout: { width: px(size), padding: insets(6, compact ? 10 : 16, 8, compact ? 10 : 16) },
          corners: corners(23, 'superellipse', 1.4),
          material: viewport.reducedTransparency ? solid : surface,
          border: { width: 1, style: 'solid', color: rgba(255, 255, 255, 0.19) },
          shadows: [{ offsetX: 0, offsetY: 6, blurRadius: 24, color: rgba(0, 0, 0, 0.36) }],
          pointerEvents: 'auto',
        }}
      >
        <Row align="center" justify="between" style={{ layout: { width: pct(100) } }}>
          <Row align="center" gapPx={2} style={{ layout: { width: px(compact ? 44 : 110) } }}>
            <Pressable
              ariaLabel={t('Playback speed')}
              onActivate={() =>
                session.set({ rate: speeds[(speeds.indexOf(rate) + 1) % speeds.length] ?? 1 })
              }
              style={small}
            >
              <Text size={12} weight={600} style={{ typography: { color: ink } }}>
                {rate}×
              </Text>
            </Pressable>
            {!compact && (
              <Pressable
                ariaLabel={t('Repeat')}
                ariaPressed={state.loop}
                onActivate={() => session.set({ loop: !state.loop })}
                style={small}
              >
                <KgxIcon
                  icon={{
                    width: 24,
                    height: 24,
                    body: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 11V9q0-3 3-3h13l-3-3m3 3-3 3m3 4v2q0 3-3 3H4l3 3m-3-3 3-3"/>',
                  }}
                  size={17}
                  color={state.loop ? rgba(118, 189, 255) : muted}
                />
              </Pressable>
            )}
          </Row>
          <Row align="center" gapPx={8}>
            {width >= 260 && (
              <Pressable
                ariaLabel={t('Back 10 seconds')}
                onActivate={() => jump(-10)}
                style={small}
              >
                <Skip />
              </Pressable>
            )}
            <Pressable
              dataKind="video-play"
              ariaLabel={playing ? t('Pause') : t('Play')}
              onActivate={() => session.set({ playing: !playing })}
              style={{
                layout: {
                  width: px(36),
                  height: px(36),
                  alignItems: 'center',
                  justifyContent: 'center',
                },
                corners: corners(18, 'round'),
                states: small.states,
              }}
            >
              <KgxIcon icon={playing ? pauseIcon : playIcon} size={25} color={ink} />
            </Pressable>
            {width >= 260 && (
              <Pressable
                ariaLabel={t('Forward 10 seconds')}
                onActivate={() => jump(10)}
                style={small}
              >
                <Skip forward />
              </Pressable>
            )}
          </Row>
          <Row
            gapPx={4}
            align="center"
            justify="end"
            style={{ layout: { width: px(compact ? 44 : 110) } }}
          >
            <Pressable
              ariaLabel={silent ? t('Unmute') : t('Mute')}
              onActivate={() => session.set({ muted: !silent })}
              style={small}
            >
              <KgxIcon name={silent || !volume ? 'volume-x' : 'volume-2'} size={16} color={ink} />
            </Pressable>
            {!compact && (
              <Box style={{ layout: { width: px(70) } }}>
                <Slider
                  aria-label={t('Volume')}
                  min={0}
                  max={1}
                  step={0.01}
                  value={silent ? 0 : volume}
                  onChange={(value) => session.set({ volume: value, muted: false })}
                />
              </Box>
            )}
          </Row>
        </Row>
        <Row align="center" gapPx={10} style={{ layout: { width: pct(100) } }}>
          <Text size={12} style={{ typography: { color: ink } }}>
            {formatDuration(time)}
          </Text>
          <Box style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
            <Slider
              aria-label={t('Video timeline')}
              min={0}
              max={Math.max(0.1, duration)}
              step={0.05}
              value={Math.min(duration, time)}
              onChange={seek}
            />
          </Box>
          <Text size={12} style={{ typography: { color: muted } }}>
            −{formatDuration(Math.max(0, duration - time))}
          </Text>
        </Row>
      </Stack>
    </Row>
  );
}
