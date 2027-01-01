/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, px, GradientMaterial, SolidMaterial } from '@kgx/ir';
import { YuzuLogo } from '@kgx/shell';
import { Box, Image, Pressable, Row, Text, useKgxUi, VideoSurface } from '@kgx/ui';
import { resolveColorToCss, resolveColorToRgbaTuple } from '@kgx/host';
import type { Account } from './ports.js';
import { ground, isBright, isColourful, shade, shine, type Ground } from './colors.js';
import { emojiArt } from './emoji.js';
import { useTranslation } from '../locale/i18n.js';

export function TintPicker<T extends Ground>({
  value,
  change,
  colours,
}: {
  value: T;
  change: (color: T) => void;
  colours: readonly T[];
}) {
  const t = useTranslation();
  const { theme } = useKgxUi();
  return (
    <Row gapPx={5} style={{ layout: { wrap: 'wrap' } }}>
      {colours.map((token) => (
        <Pressable
          key={token}
          role="radio"
          ariaChecked={token === value}
          ariaLabel={t(token)}
          onActivate={() => change(token)}
          style={{
            layout: {
              width: px(21),
              height: px(21),
              alignItems: 'center',
              justifyContent: 'center',
            },
            corners: corners(11, 'round'),
            material: new SolidMaterial(
              token === 'controlFill' ? colorToken('textPrimary', 0.14) : colorToken(token),
            ),
            border: { style: 'solid', color: colorToken('controlBorderActive'), width: 1 },
          }}
        >
          {token === value && (
            <Text
              size={13}
              weight={700}
              style={{
                typography: {
                  color:
                    token === 'controlFill'
                      ? colorToken('textPrimary')
                      : isBright(resolveColorToRgbaTuple(colorToken(token), theme))
                        ? shade
                        : shine,
                },
              }}
            >
              ✓
            </Text>
          )}
        </Pressable>
      ))}
    </Row>
  );
}

const sizes = { small: 32, profile: 42, login: 78, preview: 116 };
export const initials = (name: string) => {
  const parts = name.trim().split(/\s+/);
  const words = parts.filter((part) => /^[\p{L}\p{N}]/u.test(part));
  return (words.length > 0 ? words : parts)
    .slice(0, 2)
    .map((part) => Array.from(part)[0])
    .join('')
    .toLocaleUpperCase();
};
export function UserAvatar({
  account,
  size = 'login',
  diameterPx,
  glassRim = true,
  still = false,
  onWallpaper = false,
}: {
  account: Account;
  size?: keyof typeof sizes;
  /** Exact diameter override when embedding Lock Screen avatars in compact lists (e.g. Locator). */
  diameterPx?: number;
  glassRim?: boolean;
  still?: boolean;
  /** It lies on a picture and not on a surface of the theme, as on the lock screen. */
  onWallpaper?: boolean;
}) {
  const { viewport, theme } = useKgxUi();
  const rim = glassRim && !viewport.reducedTransparency;
  const outer = diameterPx ?? sizes[size];
  const { art, avatar, name } = account;
  const token = ground(account.color);
  const plain = token === 'controlFill';
  const bright = !plain && isBright(resolveColorToRgbaTuple(colorToken(token), theme));
  const ink = bright ? shade : plain && !onWallpaper ? colorToken('textPrimary') : shine;
  const look = !isColourful(token) ? 'colour' : bright ? 'smoke' : 'clear';
  const configuredEmoji = theme.palette.fontFamilies.emoji?.trim() ?? '';
  const usesBundledFluentEmoji =
    configuredEmoji === '' ||
    /^["']?yuzu color emoji["']?(?:,|$)/i.test(configuredEmoji);
  const emoji = art?.kind === 'emoji' && usesBundledFluentEmoji ? emojiArt(art.text, look) : undefined;
  const zoom = art?.zoom ?? 1;
  const mediaSize = outer * zoom;
  const style = {
    layout: {
      position: 'absolute' as const,
      width: px(mediaSize),
      height: px(mediaSize),
      inset: {
        left: px((outer - mediaSize) * (art?.x ?? 0.5)),
        top: px((outer - mediaSize) * (art?.y ?? 0.5)),
      },
    },
  };
  const video = avatar?.startsWith('data:video/webm');
  const animate = !still && !viewport.reducedMotion;
  return (
    <Box
      role="img"
      ariaLabel={name}
      dataKind="user-avatar"
      dataAttrs={{
        'data-rim': String(rim),
        'data-art': art?.kind ?? (avatar ? 'photo' : 'monogram'),
      }}
      style={{
        layout: {
          position: 'relative',
          width: px(outer),
          height: px(outer),
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
          overflow: 'hidden',
        },
        corners: corners(outer / 2, 'round'),
        material: new GradientMaterial(
          plain
            ? [
                {
                  offset: 0,
                  color: onWallpaper
                    ? colorToken('infoForeground', 0.26)
                    : colorToken('textPrimary', 0.14),
                },
                {
                  offset: 1,
                  color: onWallpaper
                    ? colorToken('infoForeground', 0.14)
                    : colorToken('textPrimary', 0.07),
                },
              ]
            : [
                { offset: 0, color: colorToken(token) },
                { offset: 1, color: colorToken(token === 'accent' ? 'accentHover' : token, 0.72) },
              ],
          155,
        ),
        glassRim: rim ? { preset: 'circle', radiusPx: outer / 2, opacity: 1 } : false,
        // A shade would show through a ground that is not solid.
        shadows: plain
          ? []
          : [
              {
                offsetX: 0,
                offsetY: outer / 26,
                blurRadius: outer / 7,
                color: colorToken('shadow', 0.24),
              },
            ],
      }}
    >
      {avatar ? (
        video ? (
          <VideoSurface
            src={avatar}
            autoPlay={animate}
            loop
            muted
            playsInline
            controls={false}
            objectFit="cover"
            style={style}
          />
        ) : (
          <Image alt={name} src={avatar} objectFit="cover" style={style} />
        )
      ) : !art && name === 'Yuzu' ? (
        <YuzuLogo size={outer * 0.62} color={resolveColorToCss(ink, theme, false)} />
      ) : emoji ? (
        <Image
          alt=""
          src={emoji}
          objectFit="contain"
          style={{ layout: { width: px(outer * 0.66 * zoom), height: px(outer * 0.66 * zoom) } }}
        />
      ) : (
        <Text
          size={outer * (art?.kind === 'emoji' ? 0.58 : 0.37) * zoom}
          weight={600}
          style={{
            typography: {
              ...(art?.kind === 'emoji'
                ? { fontFamily: 'emoji' as const }
                : { fontFamilyName: art?.kind === 'monogram' ? art.font : undefined }),
              color: ink,
              lineHeight: 1,
              whiteSpace: 'nowrap',
              align: 'center',
            },
          }}
        >
          {art?.text || initials(name)}
        </Text>
      )}
    </Box>
  );
}
