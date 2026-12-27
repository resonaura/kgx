/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { insets, pct, type UiStyleSpec } from '@kgx/ir';
import type { ResolvedWallpaper, WallpaperFit } from '@kgx/theme';
import { Box } from '../primitives/elements.js';
import { useKgxUi } from '../primitives/context.js';
import { Image } from '../primitives/media.js';

export interface WallpaperSurfaceProps {
  readonly wallpaper: ResolvedWallpaper;
  /** Use lightweight thumbnail sources when available (for Settings cards and Mission Control). */
  readonly thumbnail?: boolean;
  /** Crossfade duration in ms when switching wallpaper images (0 disables crossfade). */
  readonly transitionMs?: number;
  readonly style?: UiStyleSpec;
}

const FILL_STYLE: UiStyleSpec = {
  layout: { position: 'absolute', inset: insets(0), overflow: 'hidden' },
  pointerEvents: 'none',
};

const FULL_BOX: UiStyleSpec = {
  layout: { position: 'absolute', inset: insets(0), width: pct(100), height: pct(100) },
  pointerEvents: 'none',
};

const fitToObjectFit = (fit: WallpaperFit): 'cover' | 'contain' | 'fill' => {
  switch (fit) {
    case 'fit':
    case 'center':
      return 'contain';
    case 'stretch':
      return 'fill';
    case 'fill':
    case 'tile':
    default:
      return 'cover';
  }
};

function WallpaperImageLayer({
  src,
  fit,
  opacity,
  transitionMs,
}: {
  readonly src: string;
  readonly fit: WallpaperFit;
  readonly opacity: number;
  readonly transitionMs: number;
}): React.ReactElement {
  if (fit === 'tile') {
    const cells = [
      { key: 'tl', left: 0, top: 0 },
      { key: 'tr', left: 50, top: 0 },
      { key: 'bl', left: 0, top: 50 },
      { key: 'br', left: 50, top: 50 },
    ] as const;
    return (
      <Box ariaHidden style={{ ...FULL_BOX, opacity }}>
        {cells.map(({ key, left, top }) => (
          <Box
            key={key}
            ariaHidden
            style={{
              layout: {
                position: 'absolute',
                inset: { left: pct(left), top: pct(top) },
                width: pct(50),
                height: pct(50),
                overflow: 'hidden',
              },
            }}
          >
            <Image
              src={src}
              ariaHidden
              objectFit="cover"
              transitionMs={transitionMs}
              style={FULL_BOX}
            />
          </Box>
        ))}
      </Box>
    );
  }

  if (fit === 'center') {
    return (
      <Box
        ariaHidden
        style={{
          ...FULL_BOX,
          layout: {
            ...FULL_BOX.layout,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          },
          opacity,
        }}
      >
        <Image
          src={src}
          ariaHidden
          objectFit="contain"
          transitionMs={transitionMs}
          style={{
            layout: { width: pct(72), height: pct(72) },
            pointerEvents: 'none',
          }}
        />
      </Box>
    );
  }

  return (
    <Box ariaHidden style={{ ...FULL_BOX, opacity }}>
      <Image
        src={src}
        ariaHidden
        objectFit={fitToObjectFit(fit)}
        transitionMs={transitionMs}
        style={FULL_BOX}
      />
    </Box>
  );
}

/**
 * Renderer-neutral wallpaper painter supporting gradients, solids, high-resolution images,
 * all five macOS fit modes, smooth GPU crossfades, and dynamic solar twilight blending.
 */
export const WallpaperSurface = React.memo(function WallpaperSurface({
  wallpaper,
  thumbnail = false,
  transitionMs = 380,
  style,
}: WallpaperSurfaceProps): React.ReactElement {
  const reducedMotion = useKgxUi().viewport.reducedMotion;
  const fadeMs = reducedMotion ? 0 : transitionMs;
  const primarySrc = wallpaper.primaryImage
    ? thumbnail
      ? (wallpaper.primaryImage.thumb ?? wallpaper.primaryImage.src)
      : wallpaper.primaryImage.src
    : undefined;
  const secondarySrc = wallpaper.secondaryImage
    ? thumbnail
      ? (wallpaper.secondaryImage.thumb ?? wallpaper.secondaryImage.src)
      : wallpaper.secondaryImage.src
    : undefined;

  return (
    <Box
      ariaHidden
      dataKind="wallpaper"
      style={{
        ...FILL_STYLE,
        ...style,
        material: wallpaper.backdropMaterial,
      }}
    >
      {primarySrc && (
        <WallpaperImageLayer
          src={primarySrc}
          fit={wallpaper.fit}
          opacity={wallpaper.primaryImage?.opacity ?? 1}
          transitionMs={fadeMs}
        />
      )}
      {secondarySrc && wallpaper.secondaryImage && (
        <WallpaperImageLayer
          src={secondarySrc}
          fit={wallpaper.fit}
          opacity={wallpaper.secondaryImage.opacity}
          transitionMs={fadeMs}
        />
      )}
      {wallpaper.solarOverlay && (
        <Box
          ariaHidden
          style={{
            ...FULL_BOX,
            material: wallpaper.solarOverlay,
          }}
        />
      )}
    </Box>
  );
});
