/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostSurfacePointerEvent } from '@kgx/host';
import { colorToken, corners, pct, px, rgba, SolidMaterial, transparentColor } from '@kgx/ir';
import { Box, KgxIcon, Text } from '@kgx/ui';
import { PHOTO_ICONS } from '../icons.js';
import type { LibraryPhoto } from '../library/types.js';
import type { PhotosSession } from '../session.js';
import { photoName } from './names.js';
import { PhotoPicture } from './picture.js';

const WHITE = rgba(255, 255, 255, 0.96);
/** So that a white sign can be read on snow. */
const UNDER = [{ offsetX: 0, offsetY: 1, blurRadius: 4, color: rgba(0, 0, 0, 0.45) }];

function Sign({
  icon,
  text,
  at,
}: {
  readonly icon?: React.ComponentProps<typeof KgxIcon>['icon'];
  readonly text?: string;
  readonly at: 'left' | 'right';
}) {
  return (
    <Box
      style={{
        layout: {
          position: 'absolute',
          inset: { bottom: px(5), ...(at === 'left' ? { left: px(5) } : { right: px(5) }) },
          display: 'flex',
        },
        shadows: UNDER,
        corners: corners(6, 'round'),
        pointerEvents: 'none',
      }}
    >
      {icon && <KgxIcon icon={icon} size={14} color={WHITE} />}
      {text !== undefined && (
        <Text size={11} weight={600} style={{ typography: { color: WHITE, tabularNums: true } }}>
          {text}
        </Text>
      )}
    </Box>
  );
}

/** One photo among the others. */
export const PhotoTile = React.memo(function PhotoTile({
  session,
  photo,
  width,
  height,
  chosen,
  note,
  onDown,
}: {
  readonly session: PhotosSession;
  readonly photo: LibraryPhoto;
  readonly width: number;
  readonly height: number;
  readonly chosen: boolean;
  /** What is written on it, such as the days that are left. */
  readonly note?: string;
  readonly onDown: (photo: LibraryPhoto, event: HostSurfacePointerEvent) => void;
}): React.ReactElement {
  return (
    <Box
      dataKind="photos-tile"
      role="option"
      ariaLabel={photoName(photo)}
      ariaSelected={chosen}
      onPointerDownEvent={(event) => onDown(photo, event)}
      style={{
        layout: {
          position: 'relative',
          width: px(width),
          height: px(height),
          overflow: 'hidden',
          flexShrink: 0,
        },
        corners: corners(chosen ? 7 : 4, 'round'),
        material: new SolidMaterial(colorToken('textPrimary', 0.05)),
      }}
    >
      <PhotoPicture session={session} photo={photo} />
      {photo.favorite && <Sign icon={PHOTO_ICONS.hearted} at="left" />}
      {note === undefined ? (
        photo.mediaType === 'video' ? (
          <Sign icon="play" at="right" />
        ) : (
          photo.kinds.has('live') && <Sign icon={PHOTO_ICONS.live} at="right" />
        )
      ) : (
        <Sign text={note} at="right" />
      )}
      {chosen && (
        <Box
          style={{
            layout: {
              position: 'absolute',
              inset: { left: px(0), top: px(0) },
              width: pct(100),
              height: pct(100),
            },
            corners: corners(7, 'round'),
            material: new SolidMaterial(transparentColor),
            border: { width: 3, style: 'solid', color: colorToken('accent') },
            pointerEvents: 'none',
          }}
        />
      )}
    </Box>
  );
});
