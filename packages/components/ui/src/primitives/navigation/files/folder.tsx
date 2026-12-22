/* SPDX-License-Identifier: Apache-2.0. */
import { folderArtwork } from './artwork.js';
import * as React from 'react';
import { colorToken, px, type ColorValue } from '@kgx/ir';
import { resolveColorToRgbaTuple } from '@kgx/host';
import { useKgxUi } from '../../context.js';
import { Box, VectorGraphic } from '../../elements.js';

export interface FolderIconProps {
  /** Width in logical pixels. The artwork has a 5:4 aspect ratio. */
  readonly size?: number;
  readonly color?: ColorValue;
  readonly filled?: boolean;
  readonly label?: string;
  /** A custom mark centered on the front cover. */
  readonly children?: React.ReactNode;
}

export function FolderIcon({
  size = 60,
  color = colorToken('accent'),
  filled = false,
  label,
  children,
}: FolderIconProps) {
  const { theme } = useKgxUi();
  const id = 'folder' + React.useId().replace(/[^a-zA-Z0-9]/g, '');
  const [r, g, b, opacity] = resolveColorToRgbaTuple(color, theme);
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
        rawSvgMarkup={folderArtwork(id, [r, g, b], filled)}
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
