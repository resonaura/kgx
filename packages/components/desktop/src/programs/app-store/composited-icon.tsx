/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  colorToken,
  corners,
  GradientMaterial,
  insets,
  px,
  rgba,
  SolidMaterial,
  type ColorValue,
} from '@kgx/ir';
import { Box, Image, KgxIcon, type SemanticIconName } from '@kgx/ui';
import type { StoreApp } from './types.js';

/** Parses a `#rrggbb` hex string into a KazumiGX IR `ColorValue`. */
export function hexColor(value: string, alpha = 1): ColorValue {
  const clean = value.replace(/^#/, '');
  const r = Number.parseInt(clean.slice(0, 2), 16) || 0;
  const g = Number.parseInt(clean.slice(2, 4), 16) || 0;
  const b = Number.parseInt(clean.slice(4, 6), 16) || 0;
  return rgba(r, g, b, alpha);
}

export interface CompositedAppIconProps {
  readonly app: Pick<StoreApp, 'name' | 'compositedIcon' | 'iconUrl' | 'iconTone' | 'iconGlyph'>;
  readonly size?: number;
}

/**
 * Renders every third-party app icon (Flathub, native repos, AppImage, or Windows PE `.exe`)
 * through YuzuOS's uniform superellipse squircle container with adaptive background tone,
 * subtle Liquid Glass specular rim, and elevation shadow so every app looks 100% native.
 */
export function CompositedAppIcon({ app, size = 52 }: CompositedAppIconProps): React.ReactElement {
  const radius = Math.round(size * 0.235);
  const src = app.compositedIcon || app.iconUrl;
  const [c0, c1] = app.iconTone ?? ['#2d6cdf', '#1a3a8a'];
  const glyph = (app.iconGlyph ?? 'package') as SemanticIconName;

  return (
    <Box
      dataKind="store-composited-icon"
      style={{
        layout: {
          position: 'relative',
          width: px(size),
          height: px(size),
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
          overflow: 'hidden',
        },
        corners: corners(radius, 'superellipse'),
        glassRim: { preset: 'control' },
        material: new GradientMaterial(
          [
            { offset: 0, color: hexColor(c0) },
            { offset: 1, color: hexColor(c1) },
          ],
          155,
        ),
        shadows: [
          {
            offsetX: 0,
            offsetY: Math.max(2, Math.round(size * 0.08)),
            blurRadius: Math.max(8, Math.round(size * 0.26)),
            color: rgba(0, 0, 0, 0.28),
          },
        ],
      }}
    >
      {src ? (
        <Image
          src={src}
          alt={app.name}
          objectFit="cover"
          style={{ layout: { width: px(size), height: px(size) } }}
        />
      ) : (
        <KgxIcon
          name={glyph}
          size={Math.round(size * 0.48)}
          color={colorToken('accentForeground')}
        />
      )}
      <Box
        style={{
          layout: {
            position: 'absolute',
            inset: insets(0),
          },
          corners: corners(radius, 'superellipse'),
          border: { width: 1, style: 'solid', color: rgba(255, 255, 255, 0.22) },
          material: new SolidMaterial(rgba(255, 255, 255, 0)),
          pointerEvents: 'none',
        }}
      />
    </Box>
  );
}
