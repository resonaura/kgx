/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  GradientMaterial,
  pct,
  px,
  rgba,
  SolidMaterial,
  transparentColor,
} from '@kgx/ir';
import { Box, KgxIcon, Pressable, ScrollView, Stack, Text } from '@kgx/ui';
import type { LibraryPhoto } from '../library/types.js';
import type { PhotosSession } from '../session.js';
import { PhotoPicture } from './picture.js';

export interface Card {
  readonly id: string;
  readonly name: string;
  readonly more: string;
  readonly face: LibraryPhoto | undefined;
  readonly onPress: () => void;
  /** Shows them one after another. */
  readonly onPlay?: () => void;
}

const WHITE = rgba(255, 255, 255);

/** Large pictures with a name on each: years, months, memories, trips and people. */
export function Cards({
  session,
  cards,
  width = 300,
  height = 200,
  round = 18,
  label,
  playLabel = '',
}: {
  readonly session: PhotosSession;
  readonly cards: readonly Card[];
  readonly width?: number;
  readonly height?: number;
  readonly round?: number;
  readonly label: string;
  readonly playLabel?: string;
}): React.ReactElement {
  const [room, setRoom] = React.useState(780);
  const across = Math.max(1, Math.floor((room - 28 + 14) / (width + 14)));
  const side = Math.floor((room - 28 - 14 * (across - 1)) / across);
  return (
    <Box
      onLayout={(size) => {
        if (size.width > 0 && Math.abs(size.width - room) > 1) setRoom(size.width);
      }}
      style={{ layout: { display: 'flex', flexGrow: 1, minHeight: px(0), width: pct(100) } }}
    >
      {room > 0 && (
        <ScrollView
          ariaLabel={label}
          shadowSizePx={0}
          style={{ layout: { flexGrow: 1, minHeight: px(0), width: pct(100) } }}
        >
          <Box
            style={{
              layout: {
                display: 'flex',
                direction: 'row',
                wrap: 'wrap',
                gap: px(14),
                padding: insets(14, 14, 72, 14),
              },
            }}
          >
            {cards.map(({ id, name, more, face, onPress, onPlay }) => (
              <Box
                key={id}
                style={{
                  layout: {
                    position: 'relative',
                    width: px(side),
                    height: px(Math.round((side / width) * height)),
                    overflow: 'hidden',
                    flexShrink: 0,
                  },
                  corners: corners(round, 'superellipse', 1.3),
                }}
              >
                <Pressable
                  ariaLabel={more === '' ? name : `${name}, ${more}`}
                  onActivate={onPress}
                  style={{
                    layout: { width: pct(100), height: pct(100), padding: insets(0) },
                    material: new SolidMaterial(transparentColor),
                  }}
                >
                  {face && <PhotoPicture session={session} photo={face} />}
                </Pressable>
                <Stack
                  gapPx={1}
                  style={{
                    layout: {
                      position: 'absolute',
                      inset: { left: px(0), right: px(0), bottom: px(0) },
                      padding: insets(34, 16, 13, 16),
                    },
                    material: new GradientMaterial(
                      [
                        { offset: 0, color: rgba(0, 0, 0, 0) },
                        { offset: 1, color: rgba(0, 0, 0, 0.58) },
                      ],
                      180,
                    ),
                    pointerEvents: 'none',
                  }}
                >
                  <Text
                    size={19}
                    weight={700}
                    style={{ typography: { color: WHITE, truncate: true } }}
                  >
                    {name}
                  </Text>
                  {more !== '' && (
                    <Text
                      size={12}
                      weight={500}
                      style={{ typography: { color: rgba(255, 255, 255, 0.85), truncate: true } }}
                    >
                      {more}
                    </Text>
                  )}
                </Stack>
                {onPlay && (
                  <Pressable
                    ariaLabel={`${playLabel}: ${name}`}
                    onActivate={onPlay}
                    style={{
                      layout: {
                        position: 'absolute',
                        inset: { right: px(12), bottom: px(13) },
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        width: px(32),
                        height: px(32),
                      },
                      corners: corners(16, 'round'),
                      material: new SolidMaterial(rgba(255, 255, 255, 0.24)),
                      states: { hover: { material: new SolidMaterial(rgba(255, 255, 255, 0.38)) } },
                    }}
                  >
                    <KgxIcon name="play" size={14} color={WHITE} />
                  </Pressable>
                )}
              </Box>
            ))}
          </Box>
        </ScrollView>
      )}
    </Box>
  );
}

/** Says why there is nothing, and what can be done about it. */
export function Nothing({
  icon,
  title,
  children,
  action,
}: {
  readonly icon: React.ComponentProps<typeof KgxIcon>['icon'];
  readonly title: string;
  readonly children?: string;
  readonly action?: React.ReactNode;
}): React.ReactElement {
  return (
    <Stack
      align="center"
      justify="center"
      gapPx={8}
      style={{ layout: { flexGrow: 1, padding: insets(40, 32), width: pct(100) } }}
    >
      <KgxIcon icon={icon} size={40} color={colorToken('textMuted')} />
      <Text size={17} weight={700}>
        {title}
      </Text>
      {children !== undefined && (
        <Text
          size={13}
          tone="secondary"
          style={{ layout: { maxWidth: px(380) }, typography: { align: 'center' } }}
        >
          {children}
        </Text>
      )}
      {action}
    </Stack>
  );
}
