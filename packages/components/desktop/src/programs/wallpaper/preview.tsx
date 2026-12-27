/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, rgba, SolidMaterial } from '@kgx/ir';
import {
  Box,
  Picker,
  Pressable,
  Row,
  Stack,
  Text,
  Toggle,
  WallpaperSurface,
  type ResolvedWallpaper,
  type WallpaperBehavior,
  type WallpaperFamily,
  type WallpaperFit,
} from '@kgx/ui';
import type { Wishes } from '../../core/wishes.js';

const BEHAVIOR_OPTIONS: readonly { readonly value: WallpaperBehavior; readonly label: string }[] = [
  { value: 'dynamic', label: 'Dynamic (Time of Day)' },
  { value: 'automatic', label: 'Automatic (Follows Theme)' },
  { value: 'light', label: 'Light (Still)' },
  { value: 'dark', label: 'Dark (Still)' },
];

const FIT_OPTIONS: readonly { readonly value: WallpaperFit; readonly label: string }[] = [
  { value: 'fill', label: 'Fill Screen' },
  { value: 'fit', label: 'Fit to Screen' },
  { value: 'stretch', label: 'Stretch to Fill' },
  { value: 'center', label: 'Center' },
  { value: 'tile', label: 'Tile' },
];

export interface WallpaperHeroProps {
  readonly resolved: ResolvedWallpaper;
  readonly family: WallpaperFamily | undefined;
  readonly wishes: Wishes;
  readonly onWish: (patch: Partial<Wishes>) => void;
  readonly onPickVariant: (id: string) => void;
}

/** Miniature macOS display preview frame with adaptive menu bar and floating glass dock. */
function DisplayMonitor({ resolved }: { readonly resolved: ResolvedWallpaper }) {
  const barInk = resolved.topTone === 'light' ? rgba(18, 22, 30, 0.72) : rgba(255, 255, 255, 0.82);
  const barBg = resolved.topTone === 'light' ? rgba(255, 255, 255, 0.32) : rgba(12, 14, 22, 0.32);
  return (
    <Box
      role="img"
      ariaLabel={`Preview of ${resolved.variant.fullName ?? resolved.variant.name}`}
      style={{
        layout: {
          position: 'relative',
          width: px(228),
          height: px(142),
          flexShrink: 0,
          overflow: 'hidden',
        },
        corners: corners(12, 'round'),
        border: { width: 2, style: 'solid', color: colorToken('border') },
        shadows: [{ offsetX: 0, offsetY: 8, blurRadius: 20, color: rgba(0, 0, 0, 0.24) }],
      }}
    >
      <WallpaperSurface wallpaper={resolved} transitionMs={260} />
      {/* Miniature top menu bar */}
      <Row
        style={{
          layout: {
            position: 'absolute',
            inset: { left: px(0), top: px(0), right: px(0) },
            height: px(15),
            padding: insets(0, 8),
            alignItems: 'center',
            justifyContent: 'between',
          },
          material: new SolidMaterial(barBg),
        }}
      >
        <Row gapPx={5} style={{ layout: { alignItems: 'center' } }}>
          <Box
            style={{
              layout: { width: px(6), height: px(6) },
              corners: corners(3, 'round'),
              material: new SolidMaterial(barInk),
            }}
          />
          <Box
            style={{
              layout: { width: px(20), height: px(3.5) },
              corners: corners(2, 'round'),
              material: new SolidMaterial(barInk),
            }}
          />
          <Box
            style={{
              layout: { width: px(14), height: px(3.5) },
              corners: corners(2, 'round'),
              material: new SolidMaterial(barInk),
              opacity: 0.7,
            }}
          />
        </Row>
        <Box
          style={{
            layout: { width: px(18), height: px(3.5) },
            corners: corners(2, 'round'),
            material: new SolidMaterial(barInk),
          }}
        />
      </Row>
      {/* Miniature floating dock pill */}
      <Row
        style={{
          layout: {
            position: 'absolute',
            inset: { left: px(0), right: px(0), bottom: px(7) },
            justifyContent: 'center',
          },
        }}
      >
        <Row
          gapPx={4}
          style={{
            layout: {
              height: px(16),
              padding: insets(0, 6),
              alignItems: 'center',
              justifyContent: 'center',
            },
            corners: corners(6, 'round'),
            material: new SolidMaterial(rgba(255, 255, 255, 0.28)),
            border: { width: 0.75, style: 'solid', color: rgba(255, 255, 255, 0.38) },
          }}
        >
          {[
            rgba(78, 166, 255),
            rgba(255, 206, 84),
            rgba(124, 134, 240),
            rgba(88, 204, 152),
            rgba(244, 128, 108),
            rgba(182, 188, 202),
          ].map((dot, idx) => (
            <Box
              key={idx}
              style={{
                layout: { width: px(9), height: px(9) },
                corners: corners(2.5, 'round'),
                material: new SolidMaterial(dot),
              }}
            />
          ))}
        </Row>
      </Row>
    </Box>
  );
}

/** macOS System Settings -> Wallpaper top hero card: display preview + inline appearance/fit/swatches. */
export function WallpaperHero({
  resolved,
  family,
  wishes,
  onWish,
  onPickVariant,
}: WallpaperHeroProps): React.ReactElement {
  const { variant } = resolved;
  const title = variant.fullName ?? variant.name;
  const hasSwatches = Boolean(
    family && family.variants.length > 1 && family.variants.some((v) => v.swatch),
  );
  const behaviorOptions =
    variant.supportsDynamic === false
      ? BEHAVIOR_OPTIONS.filter((opt) => opt.value !== 'dynamic')
      : BEHAVIOR_OPTIONS;
  const currentBehavior: WallpaperBehavior =
    variant.supportsDynamic === false && wishes.wallpaperBehavior === 'dynamic'
      ? 'automatic'
      : wishes.wallpaperBehavior;

  return (
    <Box
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          wrap: 'wrap',
          alignItems: 'center',
          gap: px(18),
          padding: insets(14),
        },
        corners: corners(14, 'round'),
        material: new SolidMaterial(colorToken('surfaceSecondary')),
        border: { width: 1, style: 'solid', color: colorToken('border') },
      }}
    >
      <DisplayMonitor resolved={resolved} />

      <Stack gapPx={10} style={{ layout: { flexGrow: 1, minWidth: px(230) } }}>
        <Stack gapPx={2}>
          <Text tone="primary" size={16} weight={600}>
            {title}
          </Text>
          <Text tone="secondary" size={12}>
            {family?.subtitle ??
              (variant.kind === 'image'
                ? 'High-resolution desktop picture'
                : 'Adaptive procedural desktop')}
          </Text>
        </Stack>

        {hasSwatches && family && (
          <Row gapPx={7} style={{ layout: { alignItems: 'center', wrap: 'wrap' } }}>
            {family.variants.map((item) => {
              const selected = item.id === variant.id;
              const [r, g, b] = item.swatch ?? item.tint.light;
              return (
                <Pressable
                  key={item.id}
                  role="radio"
                  ariaLabel={`${family.name} ${item.name}`}
                  ariaChecked={selected}
                  title={item.name}
                  onActivate={() => onPickVariant(item.id)}
                  style={{
                    layout: {
                      width: px(24),
                      height: px(24),
                      padding: insets(0),
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    },
                    corners: corners(12, 'round'),
                    material: new SolidMaterial(rgba(0, 0, 0, 0)),
                    border: {
                      width: 2,
                      style: 'solid',
                      color: selected ? colorToken('accent') : rgba(0, 0, 0, 0),
                    },
                  }}
                >
                  <Box
                    ariaHidden
                    style={{
                      layout: { width: px(16), height: px(16) },
                      corners: corners(8, 'round'),
                      material: new SolidMaterial(rgba(r, g, b)),
                      border: { width: 0.75, style: 'solid', color: rgba(255, 255, 255, 0.35) },
                    }}
                  />
                </Pressable>
              );
            })}
          </Row>
        )}

        <Stack gapPx={6}>
          <Picker<WallpaperBehavior>
            label="Mode"
            selection={currentBehavior}
            options={behaviorOptions}
            onSelectionChange={(wallpaperBehavior) => onWish({ wallpaperBehavior })}
          />
          {variant.kind === 'image' && (
            <Picker<WallpaperFit>
              label="Placement"
              selection={wishes.wallpaperFit}
              options={FIT_OPTIONS}
              onSelectionChange={(wallpaperFit) => onWish({ wallpaperFit })}
            />
          )}
          <Toggle
            label="Show on all Spaces"
            isOn={wishes.wallpaperAllSpaces}
            onIsOnChange={(wallpaperAllSpaces) => onWish({ wallpaperAllSpaces })}
          />
        </Stack>
      </Stack>
    </Box>
  );
}
