/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { resolveColorToCss } from '@kgx/host';
import { Box, Image, KgxIcon, Row, Text, useKgxUi, VectorGraphic } from '@kgx/ui';
import { UserAvatar } from '../../lock/avatar.js';
import type { Ground } from '../../lock/colors.js';
import type {
  BatteryState,
  LocatorDevice,
  LocatorEntity,
  LocatorItem,
  LocatorPerson,
} from './types.js';
import { DeviceSilhouette, ItemSilhouette } from './device-glyphs.js';

export { DeviceSilhouette, ItemSilhouette };

const PERSON_GROUND: Readonly<Record<LocatorPerson['avatarTone'], Ground>> = {
  accent: 'accent',
  info: 'hueBlue',
  success: 'hueGreen',
  warning: 'hueOrange',
  critical: 'hueRose',
};

/** Inline battery percentage + icon with semantic low-battery / charging states. */
export function BatteryGauge({
  battery,
  compact = false,
}: {
  readonly battery: BatteryState;
  readonly compact?: boolean;
}): React.ReactElement {
  const { theme } = useKgxUi();
  const pct = Math.max(0, Math.min(100, Math.round(battery.level)));
  const fillColor = battery.charging
    ? colorToken('success')
    : pct <= 20
      ? colorToken('critical')
      : pct <= 35
        ? colorToken('warning')
        : colorToken('textPrimary');
  const fillCss = resolveColorToCss(fillColor, theme, false);
  const strokeCss = resolveColorToCss(colorToken('textSecondary'), theme, false);
  const boltCss = resolveColorToCss(colorToken('accentForeground'), theme, false);
  const innerW = Math.max(1.2, (pct / 100) * 14);
  return (
    <Row gapPx={5} align="center">
      <VectorGraphic
        preserveColors
        viewWidth={24}
        viewHeight={14}
        width={compact ? 20 : 24}
        height={compact ? 12 : 14}
        fill="none"
        rects={[
          {
            x: 1.5,
            y: 2,
            width: 18,
            height: 10,
            rx: 2.6,
            fill: 'none',
            stroke: strokeCss,
            strokeWidth: 1.4,
          },
          { x: 3.5, y: 4, width: innerW, height: 6, rx: 1.2, fill: fillCss },
        ]}
        paths={[
          {
            d: 'M21.2 5.2V8.8',
            fill: 'none',
            stroke: strokeCss,
            strokeWidth: 1.8,
            strokeLinecap: 'round',
          },
          ...(battery.charging
            ? [{ d: 'M11.6 3.5L9.2 7.2H11.5L10.4 10.6L13.1 6.7H10.8Z', fill: boltCss }]
            : []),
        ]}
      />
      <Text
        size={compact ? 11 : 12}
        weight={600}
        tone={pct <= 20 && !battery.charging ? 'critical' : 'secondary'}
      >
        {`${pct}%`}
      </Text>
    </Row>
  );
}

/** Circular dark-glass thumbnail for People, Devices, and Items in sidebar rows and detail headers. */
export function EntityThumb({
  entity,
  size = 38,
  selected = false,
}: {
  readonly entity: LocatorEntity;
  readonly size?: number;
  readonly selected?: boolean;
}): React.ReactElement {
  const imageSrc =
    entity.kind === 'person'
      ? entity.avatarUrl
      : entity.kind === 'device'
        ? entity.imageUrl
        : undefined;
  const [imgLoaded, setImgLoaded] = React.useState(false);
  React.useEffect(() => {
    setImgLoaded(false);
  }, [imageSrc]);

  if (entity.kind === 'person') {
    const p: LocatorPerson = entity;
    return (
      <Box
        style={{
          layout: { position: 'relative', width: px(size), height: px(size), flexShrink: 0 },
        }}
      >
        <UserAvatar
          diameterPx={size}
          glassRim
          still
          account={{
            id: p.id,
            name: p.name,
            color: PERSON_GROUND[p.avatarTone],
            ...(p.avatarUrl ? { avatar: p.avatarUrl } : {}),
            ...(!p.avatarUrl && p.avatarEmoji
              ? { art: { kind: 'emoji', text: p.avatarEmoji, font: '', zoom: 1, x: 0.5, y: 0.5 } }
              : {}),
          }}
        />
        {p.favorite && (
          <Box
            ariaHidden
            style={{
              layout: {
                position: 'absolute',
                inset: { right: px(-2), bottom: px(-2) },
                width: px(15),
                height: px(15),
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              },
              corners: corners(8, 'round'),
              material: new SolidMaterial(colorToken('warning')),
              border: { width: 1.5, style: 'solid', color: colorToken('surface') },
            }}
          >
            <KgxIcon name="star" size={9} color={colorToken('accentForeground')} />
          </Box>
        )}
      </Box>
    );
  }

  const iconColor = selected ? colorToken('accentForeground') : colorToken('textPrimary');
  const ringColor =
    entity.sound === 'playing'
      ? colorToken('accent')
      : entity.lost.active
        ? colorToken('critical')
        : selected
          ? colorToken('accentForeground', 0.38)
          : colorToken('borderSubtle');

  return (
    <Box
      style={{
        layout: {
          position: 'relative',
          width: px(size),
          height: px(size),
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: insets(0),
        },
        corners: corners(size / 2, 'round'),
        material: new SolidMaterial(
          selected ? colorToken('accentForeground', 0.22) : colorToken('surfaceSecondary', 0.9),
        ),
        border: { width: 1.5, style: 'solid', color: ringColor },
      }}
    >
      {entity.kind === 'device' ? (
        <>
          {(!(entity as LocatorDevice).imageUrl || !imgLoaded) && (
            <DeviceSilhouette
              form={(entity as LocatorDevice).form}
              size={Math.round(size * 0.52)}
              color={iconColor}
            />
          )}
          {(entity as LocatorDevice).imageUrl && (
            <Image
              src={(entity as LocatorDevice).imageUrl!}
              alt={entity.name}
              objectFit="contain"
              onLoad={(dim) => {
                if (dim.width > 0 && dim.height > 0) setImgLoaded(true);
              }}
              style={{
                layout: {
                  position: 'absolute',
                  width: px(Math.round(size * 0.78)),
                  height: px(Math.round(size * 0.78)),
                },
                opacity: imgLoaded ? 1 : 0,
              }}
            />
          )}
        </>
      ) : (entity as LocatorItem).badgeEmoji ? (
        <Text size={Math.round(size * 0.48)}>{(entity as LocatorItem).badgeEmoji}</Text>
      ) : (
        <ItemSilhouette
          form={(entity as LocatorItem).form}
          size={Math.round(size * 0.52)}
          color={iconColor}
        />
      )}
      {entity.sound === 'pending' && (
        <Box
          ariaHidden
          style={{
            layout: {
              position: 'absolute',
              inset: { right: px(-2), top: px(-2) },
              width: px(14),
              height: px(14),
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            },
            corners: corners(7, 'round'),
            material: new SolidMaterial(colorToken('info')),
          }}
        >
          <KgxIcon name="volume-2" size={8} color={colorToken('accentForeground')} />
        </Box>
      )}
    </Box>
  );
}

/** Small circular icon badge used on the `Me` tab stacked Liquid Glass cards. */
export function CardBadge({
  icon,
  tone,
}: {
  readonly icon: 'compass' | 'pin' | 'settings';
  readonly tone: 'info' | 'critical' | 'secondary';
}): React.ReactElement {
  const bg =
    tone === 'info'
      ? colorToken('info')
      : tone === 'critical'
        ? colorToken('critical')
        : colorToken('surfaceSecondary');
  const fg = tone === 'secondary' ? colorToken('textPrimary') : colorToken('accentForeground');
  return (
    <Box
      ariaHidden
      style={{
        layout: {
          width: px(30),
          height: px(30),
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        },
        corners: corners(15, 'round'),
        material: new SolidMaterial(bg),
        border:
          tone === 'secondary'
            ? { width: 1, style: 'solid', color: colorToken('borderSubtle') }
            : { width: 0, style: 'none', color: transparentColor },
      }}
    >
      <KgxIcon name={icon} size={15} color={fg} />
    </Box>
  );
}
