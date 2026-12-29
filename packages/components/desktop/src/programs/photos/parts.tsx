/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, rgba, SolidMaterial } from '@kgx/ir';
import { Box, Image, KgxIcon, Pressable, Text, type SemanticIconName } from '@kgx/ui';
import type { PhotoSourceKind, UnifiedPhoto } from '../sync/index.js';
import { useTranslation, useLocalize } from '../../locale/i18n.js';

export const PHOTOS_CLEAR = rgba(0, 0, 0, 0);

export const SOURCE_BADGE: Readonly<
  Record<PhotoSourceKind, readonly [string, 'hueGreen' | 'hueBlue' | 'hueViolet']>
> = {
  local: ['Disk', 'hueGreen'],
  immich: ['Immich', 'hueBlue'],
  icloud: ['iCloud', 'hueViolet'],
};

const FALLBACK_HUES = [
  'hueBlue',
  'hueViolet',
  'hueTeal',
  'hueOrange',
  'hueGreen',
  'hueRose',
] as const;

export function SidebarItem({
  label,
  icon,
  count,
  active,
  dotColor,
  onClick,
}: {
  readonly label: string;
  readonly icon: SemanticIconName;
  readonly count?: number;
  readonly active: boolean;
  readonly dotColor?: 'hueGreen' | 'hueBlue' | 'hueViolet';
  readonly onClick: () => void;
}): React.ReactElement {
  const localize = useLocalize();
  return (
    <Pressable
      ariaLabel={localize(label)}
      ariaSelected={active}
      onActivate={onClick}
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          gap: px(8),
          width: pct(100),
          height: px(30),
          padding: insets(0, 10),
        },
        corners: corners(8, 'superellipse', 1.4),
        material: new SolidMaterial(active ? colorToken('accent', 0.16) : PHOTOS_CLEAR),
        states: { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.06)) } },
      }}
    >
      <KgxIcon
        name={icon}
        size={15}
        color={active ? colorToken('accent') : colorToken('textSecondary')}
      />
      <Text
        size={12.5}
        weight={active ? 600 : 500}
        style={{
          layout: { flexGrow: 1, minWidth: px(0) },
          typography: {
            truncate: true,
            color: active ? colorToken('accent') : colorToken('textPrimary'),
          },
        }}
      >
        {localize(label)}
      </Text>
      {dotColor && (
        <Box
          style={{
            layout: { width: px(6), height: px(6), flexShrink: 0 },
            corners: corners(3, 'round'),
            material: new SolidMaterial(colorToken(dotColor)),
          }}
        />
      )}
      {count !== undefined && count > 0 && (
        <Text size={11} tone="muted" style={{ typography: { tabularNums: true } }}>
          {String(count)}
        </Text>
      )}
    </Pressable>
  );
}

export const PhotoTile = React.memo(function PhotoTile({
  photo,
  size,
  fallbackIndex,
  resolveThumb,
  onOpen,
  onToggleFavorite,
}: {
  readonly photo: UnifiedPhoto;
  readonly size: number;
  readonly fallbackIndex: number;
  readonly resolveThumb?: () => Promise<string | null>;
  readonly onOpen: () => void;
  readonly onToggleFavorite: () => void;
}) {
  const localize = useLocalize();
  const t = useTranslation();
  const rawThumb = photo.primaryThumbnailUrl ?? photo.primaryOriginalUrl;
  const needsAuthHydration = Boolean(
    resolveThumb && !photo.localPath && photo.sources.includes('immich'),
  );
  const [thumb, setThumb] = React.useState<string | undefined>(
    needsAuthHydration ? undefined : rawThumb,
  );
  React.useEffect(() => {
    if (!needsAuthHydration || !resolveThumb) {
      setThumb(rawThumb);
      return undefined;
    }
    let alive = true;
    void resolveThumb().then((url) => {
      if (alive) setThumb(url ?? rawThumb);
    });
    return () => {
      alive = false;
    };
  }, [needsAuthHydration, rawThumb, resolveThumb]);
  const fallbackHue = FALLBACK_HUES[fallbackIndex % FALLBACK_HUES.length]!;
  return (
    <Box
      dataKind="photos-tile"
      style={{
        layout: {
          position: 'relative',
          width: px(size),
          height: px(Math.round(size * 0.78)),
          overflow: 'hidden',
          display: 'flex',
          direction: 'column',
          justifyContent: 'end',
        },
        corners: corners(10, 'superellipse', 1.4),
        material: new SolidMaterial(
          thumb ? colorToken('surfaceSecondary') : colorToken(fallbackHue, 0.28),
        ),
        border: { width: 1, color: colorToken('border', 0.5) },
      }}
    >
      <Pressable
        ariaLabel={photo.filename}
        onActivate={onOpen}
        style={{
          layout: {
            position: 'absolute',
            inset: insets(0),
            width: pct(100),
            height: pct(100),
            padding: insets(0),
          },
          material: new SolidMaterial(PHOTOS_CLEAR),
        }}
      >
        {thumb && (
          <Image
            src={thumb}
            alt={photo.filename}
            objectFit="cover"
            style={{
              layout: {
                position: 'absolute',
                inset: insets(0),
                width: pct(100),
                height: pct(100),
              },
            }}
          />
        )}
      </Pressable>

      <Box
        style={{
          layout: {
            position: 'absolute',
            inset: { top: px(6), left: px(6), right: px(6) },
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            justifyContent: 'between',
          },
          pointerEvents: 'none',
        }}
      >
        <Box style={{ layout: { display: 'flex', direction: 'row', gap: px(3), wrap: 'wrap' } }}>
          {photo.sources.map((src) => {
            const [label, hue] = SOURCE_BADGE[src];
            return (
              <Box
                key={src}
                style={{
                  layout: { padding: insets(1, 5) },
                  corners: corners(4, 'superellipse', 1.4),
                  material: new SolidMaterial(colorToken(hue, 0.85)),
                }}
              >
                <Text
                  size={9.5}
                  weight={600}
                  style={{ typography: { color: rgba(255, 255, 255) } }}
                >
                  {localize(label)}
                </Text>
              </Box>
            );
          })}
        </Box>

        <Pressable
          ariaLabel={photo.favorite ? t('Unfavorite') : t('Favorite')}
          stopPropagation
          onActivate={onToggleFavorite}
          style={{
            layout: {
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: px(22),
              height: px(22),
            },
            pointerEvents: 'auto',
            corners: corners(11, 'round'),
            material: new SolidMaterial(rgba(0, 0, 0, photo.favorite ? 0.55 : 0.28)),
          }}
        >
          <KgxIcon
            name="star"
            size={11}
            color={photo.favorite ? colorToken('hueYellow') : rgba(255, 255, 255, 0.9)}
          />
        </Pressable>
      </Box>

      <Box
        style={{
          layout: { position: 'relative', padding: insets(4, 7), width: pct(100) },
          pointerEvents: 'none',
          material: new SolidMaterial(rgba(0, 0, 0, 0.45)),
        }}
      >
        <Text
          size={10.5}
          weight={500}
          style={{ typography: { truncate: true, color: rgba(255, 255, 255, 0.96) } }}
        >
          {photo.filename}
        </Text>
      </Box>
    </Box>
  );
});
