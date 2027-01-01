/* SPDX-License-Identifier: Apache-2.0. */
import { coverArtwork } from './covers.js';
import { readToken } from '@kgx/theme';
import * as React from 'react';
import { colorToken, px, rgba, type ColorValue } from '@kgx/ir';
import { resolveColorToRgbaTuple } from '@kgx/host';
import { useKgxUi } from '../../context.js';
import { Box, VectorGraphic } from '../../elements.js';
import { KgxIcon } from '../../icons/lucide.js';
import type { IconSource } from '../../icons/types.js';

export interface FolderIconProps {
  /** Width in logical pixels. The artwork has a 5:4 aspect ratio. */
  readonly size?: number;
  readonly color?: ColorValue;
  readonly filled?: boolean;
  readonly label?: string;
  /** A custom mark centered on the front cover. */
  readonly children?: React.ReactNode;
}

export function FolderIcon({ size = 60, color, filled = false, label, children }: FolderIconProps) {
  const { theme, design } = useKgxUi();
  const tokens = design?.resolved.tokens;
  const kind = tokens && readToken(tokens, 'desktop.folder');
  const tint = tokens && readToken(tokens, 'desktop.folderTint');
  const fallback =
    typeof tint === 'number' && tint >= 0
      ? rgba(tint >> 16, (tint >> 8) & 255, tint & 255)
      : colorToken('accent');
  const id = 'folder' + React.useId().replace(/[^a-zA-Z0-9]/g, '');
  const [r, g, b, opacity] = resolveColorToRgbaTuple(color ?? fallback, theme);
  const width = Number.isFinite(size) ? Math.max(1, size) : 60;
  const height = width * 0.8;
  return (
    <Box
      role={label ? 'img' : undefined}
      ariaLabel={label}
      ariaHidden={!label}
      dataKind="folder-icon"
      style={{
        layout: { width: px(width), height: px(height), position: 'relative', flexShrink: 0 },
        opacity,
        pointerEvents: 'none',
      }}
    >
      <VectorGraphic
        preserveColors
        ariaHidden
        width={width}
        height={height}
        viewWidth={500}
        viewHeight={400}
        rawSvgMarkup={coverArtwork(kind, id, [r, g, b], filled, theme.mode === 'dark')}
      />
      {children != null && (
        <Box
          style={{
            layout: {
              position: 'absolute',
              inset: { top: px(width * 0.144), bottom: px(0), left: px(0), right: px(0) },
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            },
          }}
        >
          {children}
        </Box>
      )}
    </Box>
  );
}

/** Tactile macOS-style debossed engraving centered on a folder's front cover. */
export function FolderEngraving({
  icon,
  size,
}: {
  readonly icon: IconSource;
  readonly size: number;
}): React.ReactElement {
  const bevel = Math.max(0.85, size * 0.042);
  const layer = (top: number) => ({
    layout: {
      position: 'absolute' as const,
      inset: { top: px(top), left: px(0) },
      width: px(size),
      height: px(size),
      display: 'flex' as const,
      alignItems: 'center' as const,
      justifyContent: 'center' as const,
    },
  });
  return (
    <Box
      style={{
        layout: {
          position: 'relative',
          width: px(size),
          height: px(size),
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        },
      }}
    >
      <Box ariaHidden style={layer(bevel)}>
        <KgxIcon icon={icon} size={size} color={colorToken('infoForeground', 0.36)} />
      </Box>
      <Box ariaHidden style={layer(-bevel * 0.55)}>
        <KgxIcon icon={icon} size={size} color={colorToken('shadow', 0.46)} />
      </Box>
      <KgxIcon icon={icon} size={size} color={colorToken('shadow', 0.54)} />
    </Box>
  );
}
