/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { corners, insets, px, rgba, SolidMaterial } from '@kgx/ir';
import { Box, Glass, Image, KgxIcon, Pressable, Row, Stack, Text } from '@kgx/ui';
import { usePort, useShell } from '../view/context.js';

/** Floating Liquid Glass Now Playing media widget displayed on the YuzuOS Lock Screen. */
export const LockNowPlaying = React.memo(function LockNowPlaying(): React.ReactElement | null {
  const shell = useShell();
  const cc = usePort(shell.controls);
  const np = cc.nowPlaying;

  if (!np.title || np.title === 'Not Playing') return null;

  return (
    <Glass
      paddingPx={0}
      radiusPx={22}
      style={{
        layout: { width: px(320), padding: insets(10, 14) },
        border: { width: 1, style: 'solid', color: rgba(255, 255, 255, 0.22) },
      }}
    >
      <Row align="center" gapPx={12}>
        <Box
          style={{
            layout: {
              width: px(42),
              height: px(42),
              flexShrink: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              overflow: 'hidden',
            },
            corners: corners(10, 'superellipse', 1.4),
            material: new SolidMaterial(rgba(250, 48, 92, 0.32)),
          }}
        >
          {np.artworkUrl ? (
            <Image
              src={np.artworkUrl}
              alt={np.title}
              objectFit="cover"
              style={{ layout: { width: px(42), height: px(42) } }}
            />
          ) : (
            <KgxIcon name="music" size={18} color={rgba(255, 255, 255, 0.96)} />
          )}
        </Box>
        <Stack gapPx={1} style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
          <Text
            size={13}
            weight={600}
            style={{ typography: { truncate: true, color: rgba(255, 255, 255, 0.96) } }}
          >
            {np.title}
          </Text>
          {np.artist && (
            <Text
              size={11}
              style={{ typography: { truncate: true, color: rgba(255, 255, 255, 0.72) } }}
            >
              {np.artist}
              {np.source ? ` · ${np.source === 'rsnra' ? 'rsnra.link' : np.source}` : ''}
            </Text>
          )}
        </Stack>
        <Row align="center" gapPx={2} style={{ layout: { flexShrink: 0 } }}>
          <Pressable
            ariaLabel="Previous Track"
            onActivate={() => shell.controls.stepNowPlaying(-1)}
            style={{ layout: { padding: insets(5) }, cursor: 'pointer' }}
          >
            <KgxIcon name="chevron-left" size={16} color={rgba(255, 255, 255, 0.84)} />
          </Pressable>
          <Pressable
            ariaLabel={np.playing ? 'Pause' : 'Play'}
            onActivate={() => shell.controls.toggleNowPlaying()}
            style={{
              layout: {
                width: px(30),
                height: px(30),
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              },
              corners: corners(15, 'round'),
              material: new SolidMaterial(rgba(255, 255, 255, 0.2)),
              cursor: 'pointer',
            }}
          >
            <KgxIcon
              name={np.playing ? 'pause' : 'play'}
              size={15}
              color={rgba(255, 255, 255, 0.98)}
            />
          </Pressable>
          <Pressable
            ariaLabel="Next Track"
            onActivate={() => shell.controls.stepNowPlaying(1)}
            style={{ layout: { padding: insets(5) }, cursor: 'pointer' }}
          >
            <KgxIcon name="chevron-right" size={16} color={rgba(255, 255, 255, 0.84)} />
          </Pressable>
        </Row>
      </Row>
    </Glass>
  );
});
