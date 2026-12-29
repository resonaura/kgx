/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useTranslation, useLocalize } from '../../locale/i18n.js';
import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import {
  Box,
  KgxIcon,
  Pressable,
  Row,
  Section,
  Stack,
  Text,
  WallpaperSurface,
  type SolarState,
  type WallpaperBehavior,
  type WallpaperFamily,
  type WallpaperVariant,
} from '@kgx/ui';
import { resolveDesktopWallpaper, type WallpaperName } from '../../core/wallpapers.js';

/** Single macOS-style wallpaper card with split Light/Dark preview for adaptive/dynamic items. */
export function WallpaperTile({
  variant,
  selected,
  dark,
  behavior,
  solar,
  onSelect,
  onRemove,
}: {
  readonly variant: WallpaperVariant;
  readonly selected: boolean;
  readonly dark: boolean;
  readonly behavior: WallpaperBehavior;
  readonly solar: SolarState;
  readonly onSelect: () => void;
  readonly onRemove?: () => void;
}): React.ReactElement {
  const localize = useLocalize();
  const t = useTranslation();

  const showSplit =
    variant.kind !== 'solid' &&
    (variant.category === 'collections' || variant.category === 'dynamic');
  const lightResolved = React.useMemo(
    () => resolveDesktopWallpaper(variant.id, { dark: false, behavior: 'light', solar }),
    [variant.id, solar],
  );
  const darkResolved = React.useMemo(
    () => resolveDesktopWallpaper(variant.id, { dark: true, behavior: 'dark', solar }),
    [variant.id, solar],
  );
  const singleResolved = React.useMemo(
    () => resolveDesktopWallpaper(variant.id, { dark, behavior, solar }),
    [variant.id, dark, behavior, solar],
  );

  return (
    <Stack gapPx={5} style={{ layout: { width: px(124), flexShrink: 0 } }}>
      <Box style={{ layout: { position: 'relative', width: px(124), height: px(76) } }}>
        <Pressable
          role="radio"
          ariaLabel={variant.fullName ?? localize(variant.name)}
          ariaChecked={selected}
          onActivate={onSelect}
          style={{
            layout: {
              position: 'relative',
              width: px(124),
              height: px(76),
              padding: insets(0),
              overflow: 'hidden',
            },
            corners: corners(10, 'round'),
            border: {
              width: selected ? 2.5 : 1,
              style: 'solid',
              color: selected ? colorToken('accent') : colorToken('border'),
            },
            ...(selected
              ? {
                  shadows: [
                    { offsetX: 0, offsetY: 4, blurRadius: 12, color: colorToken('shadow', 0.24) },
                  ],
                }
              : {}),
          }}
        >
          {showSplit ? (
            <>
              <WallpaperSurface wallpaper={lightResolved} thumbnail transitionMs={0} />
              <Box
                ariaHidden
                style={{
                  layout: {
                    position: 'absolute',
                    inset: { left: pct(50), top: px(0), right: px(0), bottom: px(0) },
                    overflow: 'hidden',
                  },
                }}
              >
                <Box
                  ariaHidden
                  style={{
                    layout: {
                      position: 'absolute',
                      inset: { left: px(-62), top: px(0) },
                      width: px(124),
                      height: px(76),
                    },
                  }}
                >
                  <WallpaperSurface wallpaper={darkResolved} thumbnail transitionMs={0} />
                </Box>
              </Box>
            </>
          ) : (
            <WallpaperSurface wallpaper={singleResolved} thumbnail transitionMs={0} />
          )}

          {variant.supportsDynamic && variant.category === 'dynamic' && (
            <Box
              ariaHidden
              style={{
                layout: {
                  position: 'absolute',
                  inset: { right: px(5), bottom: px(5) },
                  width: px(18),
                  height: px(18),
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                },
                corners: corners(9, 'round'),
                material: new SolidMaterial(colorToken('shadow', 0.45)),
              }}
            >
              <KgxIcon name="sun" size={11} color={colorToken('infoForeground')} />
            </Box>
          )}
        </Pressable>

        {onRemove && (
          <Pressable
            ariaLabel={t('removeNamed', { name: localize(variant.name) })}
            title={t('removeNamed', { name: localize(variant.name) })}
            onActivate={onRemove}
            style={{
              layout: {
                position: 'absolute',
                inset: { right: px(4), top: px(4) },
                width: px(20),
                height: px(20),
                padding: insets(0),
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              },
              corners: corners(10, 'round'),
              material: new SolidMaterial(colorToken('shadow', 0.68)),
            }}
          >
            <KgxIcon name="trash" size={11} color={colorToken('infoForeground')} />
          </Pressable>
        )}
      </Box>

      <Row gapPx={5} style={{ layout: { alignItems: 'center', justifyContent: 'center' } }}>
        {variant.swatch && (
          <Box
            ariaHidden
            style={{
              layout: { width: px(8), height: px(8), flexShrink: 0 },
              corners: corners(4, 'round'),
              material: new SolidMaterial({
                kind: 'rgba',
                r: variant.swatch[0],
                g: variant.swatch[1],
                b: variant.swatch[2],
                a: 1,
              }),
            }}
          />
        )}
        <Text
          tone={selected ? 'primary' : 'secondary'}
          size={11}
          weight={selected ? 600 : 500}
          style={{ typography: { whiteSpace: 'nowrap' } }}
        >
          {localize(variant.name)}
        </Text>
      </Row>
    </Stack>
  );
}

/** Grouped family section (e.g. Glide colorways, Dynamic Desktop, Gradients, Colors). */
export function FamilySection({
  family,
  activeId,
  dark,
  behavior,
  solar,
  onSelect,
  onRemove,
  headerAction,
}: {
  readonly family: WallpaperFamily;
  readonly activeId: WallpaperName;
  readonly dark: boolean;
  readonly behavior: WallpaperBehavior;
  readonly solar: SolarState;
  readonly onSelect: (id: string) => void;
  readonly onRemove?: (id: string) => void;
  readonly headerAction?: React.ReactNode;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  return (
    <Section header={family.name} footer={family.subtitle}>
      <Stack gapPx={10} style={{ layout: { padding: insets(10, 12) } }}>
        {headerAction && (
          <Row style={{ layout: { alignItems: 'center', justifyContent: 'between' } }}>
            <Text tone="secondary" size={12}>
              {t('Wallpapers: {count}', { count: family.variants.length })}
            </Text>
            {headerAction}
          </Row>
        )}
        <Row
          role="radiogroup"
          ariaLabel={localize(family.name)}
          gapPx={10}
          style={{ layout: { wrap: 'wrap', alignItems: 'start' } }}
        >
          {family.variants.map((variant) => (
            <WallpaperTile
              key={variant.id}
              variant={variant}
              selected={variant.id === activeId}
              dark={dark}
              behavior={behavior}
              solar={solar}
              onSelect={() => onSelect(variant.id)}
              {...(onRemove && variant.origin === 'user'
                ? { onRemove: () => onRemove(variant.id) }
                : {})}
            />
          ))}
        </Row>
      </Stack>
    </Section>
  );
}
