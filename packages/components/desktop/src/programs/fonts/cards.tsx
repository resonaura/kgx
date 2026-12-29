/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { Box, KgxBadge, Pressable, Row, Stack, Text } from '@kgx/ui';
import type { FontRoles } from '../../core/fonts.js';
import type { FontFamilyRecord } from './types.js';
import { useTranslation, useLocalize } from '../../locale/i18n.js';

function previewGlyphOf(font: FontFamilyRecord): string {
  if (font.isEmoji || font.category === 'emoji') return '😀🥳🚀🇺🇦';
  if (font.scripts.includes('Arabic') && !font.scripts.includes('Latin')) return 'أبجد';
  if (font.scripts.includes('Hebrew') && !font.scripts.includes('Latin')) return 'אבגד';
  if (font.scripts.includes('Devanagari') && !font.scripts.includes('Latin')) return 'अआइ';
  if (font.scripts.includes('Thai') && !font.scripts.includes('Latin')) return 'กขค';
  if (font.scripts.includes('Armenian') && !font.scripts.includes('Latin')) return 'ԱԲԳ';
  if (font.scripts.includes('Georgian') && !font.scripts.includes('Latin')) return 'აბგ';
  if (font.scripts.includes('Japanese') && !font.scripts.includes('Latin')) return 'あア漢';
  if (font.scripts.includes('Korean') && !font.scripts.includes('Latin')) return '가나다';
  if (font.scripts.some((s) => s.startsWith('Chinese')) && !font.scripts.includes('Latin')) {
    return '永字八';
  }
  return 'Aa';
}

export function FontsSpecimenGrid({
  families,
  roles,
  columns,
  onSelect,
}: {
  readonly families: readonly FontFamilyRecord[];
  readonly roles: FontRoles;
  readonly columns: number;
  readonly onSelect: (id: string) => void;
}): React.ReactElement {
  const localize = useLocalize();
  const t = useTranslation();
  return (
    <Box
      style={{
        layout: {
          display: 'grid',
          gridColumns: columns,
          gap: px(12),
          width: pct(100),
        },
      }}
    >
      {families.map((font) => {
        const isActive =
          roles.ui === font.family || roles.mono === font.family || roles.emoji === font.family;
        return (
          <Pressable
            key={font.id}
            ariaLabel={t('{family}, styles: {count}', {
              family: font.family,
              count: font.faces.length,
            })}
            onActivate={() => onSelect(font.id)}
            style={{
              layout: {
                display: 'flex',
                direction: 'column',
                justifyContent: 'between',
                height: px(152),
                padding: insets(14),
                overflow: 'hidden',
              },
              corners: corners(16, 'superellipse', 1.4),
              material: new SolidMaterial(colorToken('surfaceSecondary')),
              border: {
                width: 0.5,
                style: 'solid',
                color: isActive ? colorToken('accent', 0.65) : colorToken('borderSubtle'),
              },
              opacity: font.enabled ? 1 : 0.5,
              states: {
                hover: { material: new SolidMaterial(colorToken('surfaceHover')) },
                pressed: { material: new SolidMaterial(colorToken('surfaceActive')) },
              },
            }}
          >
            <Row align="center" justify="between" gapPx={6}>
              <Text size={11} tone="muted">
                {font.faces.length === 1
                  ? t('1 style')
                  : t('{count} styles', { count: font.faces.length })}
              </Text>
              {isActive && <KgxBadge label={t('Active')} tone="accent" />}
            </Row>
            <Box
              style={{
                layout: {
                  flexGrow: 1,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  overflow: 'hidden',
                },
              }}
            >
              <Text
                fontFamily={font.isEmoji ? 'emoji' : undefined}
                fontFamilyName={font.family}
                size={font.isEmoji ? 28 : 42}
                weight={500}
                style={{ typography: { lineHeight: 1.1, truncate: true } }}
              >
                {previewGlyphOf(font)}
              </Text>
            </Box>
            <Stack gapPx={1}>
              <Text size={13} weight={600} style={{ typography: { truncate: true } }}>
                {font.family}
              </Text>
              <Text size={11} tone="muted" style={{ typography: { truncate: true } }}>
                {font.scripts
                  .slice(0, 3)
                  .map((script) => localize(script))
                  .join(' · ')}
              </Text>
            </Stack>
          </Pressable>
        );
      })}
    </Box>
  );
}

export function FontsSpecimenList({
  families,
  onSelect,
}: {
  readonly families: readonly FontFamilyRecord[];
  readonly onSelect: (id: string) => void;
}): React.ReactElement {
  const localize = useLocalize();
  const t = useTranslation();
  return (
    <Stack gapPx={4} style={{ layout: { width: pct(100) } }}>
      {families.map((font) => (
        <Pressable
          key={font.id}
          ariaLabel={font.family}
          onActivate={() => onSelect(font.id)}
          style={{
            layout: {
              display: 'flex',
              direction: 'row',
              alignItems: 'center',
              justifyContent: 'between',
              gap: px(16),
              padding: insets(10, 14),
            },
            corners: corners(12, 'round'),
            material: new SolidMaterial(colorToken('surfaceSecondary')),
            border: { width: 0.5, style: 'solid', color: colorToken('borderSubtle') },
            opacity: font.enabled ? 1 : 0.5,
            states: { hover: { material: new SolidMaterial(colorToken('surfaceHover')) } },
          }}
        >
          <Stack gapPx={1} style={{ layout: { width: px(180), flexShrink: 0 } }}>
            <Text size={13.5} weight={600} style={{ typography: { truncate: true } }}>
              {font.family}
            </Text>
            <Text size={11} tone="muted">
              {t('Styles: {count} · {category}', {
                count: font.faces.length,
                category: localize(font.category),
              })}
            </Text>
          </Stack>
          <Box style={{ layout: { flexGrow: 1, minWidth: px(0), overflow: 'hidden' } }}>
            <Text
              fontFamily={font.isEmoji ? 'emoji' : undefined}
              fontFamilyName={font.family}
              size={17}
              style={{ typography: { truncate: true } }}
            >
              {font.isEmoji
                ? '😀 🥳 🚀 🔥 🌈 🦊 🍣 🏔️ 🇺🇦 🇨🇦 🇯🇵'
                : 'The quick brown fox jumps over the lazy dog · Съешь ещё мягких булок'}
            </Text>
          </Box>
        </Pressable>
      ))}
    </Stack>
  );
}
