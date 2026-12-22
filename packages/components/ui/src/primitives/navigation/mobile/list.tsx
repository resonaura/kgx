/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { useKgxUi } from '../../context.js';
import { Box, Pressable, Stack, Text } from '../../elements.js';
import { GlassRim } from '../../glass-rim.js';
import { KgxIcon } from '../../icons/lucide.js';

export interface NavigationListItem<T extends string = string> {
  readonly value: T;
  readonly label: string;
  readonly icon?: React.ReactNode;
  readonly badge?: string | number;
}

export interface NavigationListSection<T extends string = string> {
  readonly title?: string;
  readonly items: readonly NavigationListItem<T>[];
}

export interface NavigationListProps<T extends string = string> {
  readonly id?: string;
  readonly sections: readonly NavigationListSection<T>[];
  /** Prefix of the rows' ids, for tests and deep links. */
  readonly idPrefix?: string;
  readonly onSelect: (value: T) => void;
}

function NavigationRow<T extends string>({
  item,
  id,
  divided,
  onSelect,
}: {
  readonly item: NavigationListItem<T>;
  readonly id?: string;
  readonly divided: boolean;
  readonly onSelect: (value: T) => void;
}): React.ReactElement {
  const lit = { material: new SolidMaterial(colorToken('surfaceHover')) };
  return (
    <Pressable
      id={id}
      dataKind="navigation-list-item"
      ariaLabel={item.badge === undefined ? item.label : `${item.label}, ${String(item.badge)}`}
      onActivate={() => onSelect(item.value)}
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          gap: px(13),
          width: pct(100),
          minHeight: px(50),
          padding: insets(8, 14),
        },
        border: {
          width: 0,
          style: 'solid',
          color: colorToken('borderSubtle'),
          sides: { top: { width: divided ? 1 : 0 } },
        },
        states: { hover: lit, pressed: lit },
      }}
    >
      {item.icon}
      <Text
        size={14}
        weight={500}
        style={{
          layout: { flexGrow: 1, minWidth: px(0) },
          typography: { maxLines: 1 },
        }}
      >
        {item.label}
      </Text>
      {item.badge !== undefined && (
        <Text size={12} tone="muted" style={{ typography: { tabularNums: true } }}>
          {String(item.badge)}
        </Text>
      )}
      <KgxIcon name="chevron-right" size={16} color={colorToken('textMuted')} />
    </Pressable>
  );
}

/** Everything a sidebar would offer, as grouped lists with rows a finger can hit. */
export function NavigationList<T extends string = string>({
  id,
  sections,
  idPrefix,
  onSelect,
}: NavigationListProps<T>): React.ReactElement {
  const { theme } = useKgxUi();
  const radius = theme.palette.radii.card;
  return (
    <Stack id={id} gapPx={18} dataKind="navigation-list">
      {sections
        .filter((section) => section.items.length > 0)
        .map((section) => (
          <Stack key={section.title ?? section.items[0]?.value} gapPx={7}>
            {section.title && (
              <Text
                tone="muted"
                size={10}
                weight={600}
                style={{
                  layout: { padding: insets(0, 14) },
                  typography: { letterSpacing: 0.11, lineHeight: 1.5 },
                }}
              >
                {section.title}
              </Text>
            )}
            <Box
              style={{
                layout: {
                  position: 'relative',
                  display: 'flex',
                  direction: 'column',
                  overflow: 'hidden',
                },
                corners: corners(radius),
                material: new SolidMaterial(colorToken('card')),
              }}
            >
              {section.items.map((item, index) => (
                <NavigationRow
                  key={item.value}
                  id={idPrefix === undefined ? undefined : `${idPrefix}${item.value}`}
                  item={item}
                  divided={index > 0}
                  onSelect={onSelect}
                />
              ))}
              <GlassRim preset="card" radiusPx={radius} opacity={0.5} />
            </Box>
          </Stack>
        ))}
    </Stack>
  );
}
