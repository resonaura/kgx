/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, type UiStyleSpec } from '@kgx/ir';
import { Box, Glass, Image, KgxIcon, Pressable, Row, Stack, Text } from '@kgx/ui';
import type { useCast } from '../cast/panels.js';
import type { DesktopShell } from '../core/shell.js';
import { useTranslation } from '../locale/i18n.js';
import type { ControlSlotRect, NowPlayingState } from './types.js';

type CastViewState = ReturnType<typeof useCast>;

export function NowPlayingTileBody({
  slot,
  radius,
  tileShellStyle,
  nowPlaying,
  casting,
  edit,
  shell,
  onOpenStatus,
}: {
  readonly slot: ControlSlotRect;
  readonly radius: number;
  readonly tileShellStyle: UiStyleSpec;
  readonly nowPlaying: NowPlayingState;
  readonly casting: CastViewState;
  readonly edit: boolean;
  readonly shell: DesktopShell;
  readonly onOpenStatus: (menu: 'wifi' | 'bluetooth' | 'sound') => void;
}): React.ReactElement {
  const t = useTranslation();
  const media = casting.media;
  const np = media
    ? {
        playing: media.playing,
        title: media.media?.title ?? 'Casting Media',
        artist: casting.devices.find((d) => d.id === media.id)?.name ?? '',
        artworkUrl: undefined as string | undefined,
      }
    : nowPlaying;
  const artSize = slot.size === '2x2' ? 44 : 34;

  return (
    <Glass paddingPx={0} radiusPx={radius} style={tileShellStyle}>
      <Stack
        justify="between"
        style={{ layout: { width: pct(100), height: pct(100), padding: insets(12, 14) } }}
      >
        <Row align="center" justify="between" gapPx={10}>
          <Row align="center" gapPx={10} style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
            <Box
              style={{
                layout: {
                  width: px(artSize),
                  height: px(artSize),
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  overflow: 'hidden',
                },
                corners: corners(10, 'superellipse', 1.4),
                material: new SolidMaterial(
                  np.playing ? colorToken('accent', 0.28) : colorToken('textPrimary', 0.12),
                ),
              }}
            >
              {np.artworkUrl ? (
                <Image
                  src={np.artworkUrl}
                  alt={np.title}
                  objectFit="cover"
                  style={{ layout: { width: px(artSize), height: px(artSize) } }}
                />
              ) : (
                <KgxIcon
                  name="music"
                  size={18}
                  color={np.playing ? colorToken('accent') : colorToken('textSecondary')}
                />
              )}
            </Box>
            {slot.size !== '2x2' && (
              <Stack gapPx={1} style={{ layout: { minWidth: px(0), flexGrow: 1 } }}>
                <Text size={13} weight={600} style={{ typography: { truncate: true } }}>
                  {np.title}
                </Text>
                {np.artist && (
                  <Text size={11} tone="secondary" style={{ typography: { truncate: true } }}>
                    {np.artist}
                  </Text>
                )}
              </Stack>
            )}
          </Row>
          {slot.size === '2x2' && (
            <Pressable
              ariaLabel={t('Sound Output')}
              onActivate={() => !edit && onOpenStatus('sound')}
              style={{ layout: { padding: insets(4) }, cursor: 'pointer' }}
            >
              <KgxIcon name="volume-2" size={17} />
            </Pressable>
          )}
        </Row>

        {slot.size === '2x2' && (
          <Stack gapPx={1}>
            <Text size={13.5} weight={600} style={{ typography: { truncate: true } }}>
              {np.title}
            </Text>
            {np.artist && (
              <Text size={11} tone="secondary" style={{ typography: { truncate: true } }}>
                {np.artist}
              </Text>
            )}
          </Stack>
        )}

        <Row justify="between" align="center" style={{ layout: { padding: insets(0, 6) } }}>
          <Pressable
            ariaLabel={t('Previous Track')}
            onActivate={() => !edit && shell.controls.stepNowPlaying(-1)}
            style={{ layout: { padding: insets(4) }, cursor: 'pointer' }}
          >
            <KgxIcon name="chevron-left" size={18} color={colorToken('textSecondary')} />
          </Pressable>
          <Pressable
            ariaLabel={t(np.playing ? 'castPause' : 'castPlay')}
            onActivate={() =>
              !edit &&
              (media
                ? shell.ports.cast?.control(media.id, 'media', {
                    action: media.playing ? 'pause' : 'play',
                  })
                : shell.controls.toggleNowPlaying())
            }
            style={{ layout: { padding: insets(4) }, cursor: 'pointer' }}
          >
            <KgxIcon
              name={np.playing ? 'pause' : 'play'}
              size={20}
              color={colorToken('textPrimary')}
            />
          </Pressable>
          <Pressable
            ariaLabel={t('Next Track')}
            onActivate={() => !edit && shell.controls.stepNowPlaying(1)}
            style={{ layout: { padding: insets(4) }, cursor: 'pointer' }}
          >
            <KgxIcon name="chevron-right" size={18} color={colorToken('textSecondary')} />
          </Pressable>
        </Row>
      </Stack>
    </Glass>
  );
}
