/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import * as React from 'react';
import { toolbarContract } from '@kgx/contracts';
import { SkinRim, useSkin } from '../../design/skin.js';
import { colorToken, corners, insets, px } from '@kgx/ir';
import type { UiStyleSpec } from '@kgx/ir';
import { composeStyles } from '../../styles/sheet.js';
import {
  CONTROL_SIZES,
  createPersistentBarBackdropMaterial,
  type ControlSize,
} from '../../tokens/controls.js';
import { useKgxUi } from '../context.js';
import { Box, KgxLink, Row, Stack, Text } from '../elements.js';
import { Button } from './button.js';
import { ButtonGroupContext, useControlSize } from './controllable.js';

export interface ToolbarItem {
  readonly id?: string;
  readonly label: string;
  readonly icon?: React.ReactNode;
  readonly href?: string;
  readonly target?: string;
  readonly disabled?: boolean;
  readonly pressed?: boolean;
  readonly onSelect?: () => void;
}

export type ToolbarEntry = readonly ToolbarItem[] | React.ReactNode | 'spacer';

export interface ToolbarProps {
  readonly id?: string;
  readonly items?: readonly ToolbarEntry[];
  readonly children?: React.ReactNode;
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly size?: ControlSize;
  readonly orientation?: 'horizontal' | 'vertical';
  readonly isAttached?: boolean;
  readonly groupStyle?: UiStyleSpec;
}

export interface ToolbarTitleProps {
  readonly id?: string;
  readonly title?: React.ReactNode;
  readonly subtitle?: React.ReactNode;
  readonly children?: React.ReactNode;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}

export function ToolbarTitle({
  id,
  title,
  subtitle,
  children,
  className,
  style,
}: ToolbarTitleProps): React.ReactElement {
  return (
    <Stack
      id={id}
      gapPx={1}
      className={className}
      style={composeStyles({ layout: { minWidth: px(0) } }, style)}
    >
      <Text
        size={14}
        weight={600}
        style={{ typography: { size: 14, weight: 600, truncate: true, lineHeight: 1.2 } }}
      >
        {title ?? children}
      </Text>
      {subtitle != null && subtitle !== false && (
        <Text
          size={11.5}
          tone="muted"
          style={{ typography: { size: 11.5, truncate: true, lineHeight: 1.2 } }}
        >
          {subtitle}
        </Text>
      )}
    </Stack>
  );
}

export const KgxToolbarTitle = ToolbarTitle;

function isToolbarGroup(entry: ToolbarEntry): entry is readonly ToolbarItem[] {
  return (
    Array.isArray(entry) &&
    entry.every(
      (item) =>
        item != null && typeof item === 'object' && !React.isValidElement(item) && 'label' in item,
    )
  );
}

function ToolbarButtonGroup({
  items,
  size,
  style,
}: {
  readonly items: readonly ToolbarItem[];
  readonly size: ControlSize;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const dim = CONTROL_SIZES[size];
  return (
    <ToolbarGroup size={size} style={style}>
      {items.map((item, idx) =>
        item.href != null && !item.disabled ? (
          <KgxLink
            key={`${item.label}-${idx}`}
            href={item.href}
            target={item.target}
            rel={item.target === '_blank' ? 'noopener' : undefined}
            title={item.icon != null ? item.label : undefined}
            id={item.id}
            style={{
              layout: {
                height: px(dim.height),
                padding: insets(0, dim.padX),
                flexShrink: 0,
                alignItems: 'center',
                justifyContent: 'center',
              },
              typography: { size: dim.fontSize, color: colorToken('textPrimary') },
            }}
            onPress={item.onSelect}
          >
            {item.icon ?? (
              <Text size={13} weight={500}>
                {item.label}
              </Text>
            )}
          </KgxLink>
        ) : (
          <Button
            key={`${item.label}-${idx}`}
            id={item.id}
            variant="plain"
            size={size}
            icon={item.icon}
            aria-label={item.icon != null ? item.label : undefined}
            title={item.icon != null ? item.label : undefined}
            aria-pressed={item.pressed}
            disabled={item.disabled}
            onPress={item.onSelect}
          >
            {item.icon == null ? item.label : undefined}
          </Button>
        ),
      )}
    </ToolbarGroup>
  );
}

export function Toolbar({
  id,
  items,
  children,
  'aria-label': ariaLabel,
  className,
  style,
  size: explicitSize,
  orientation = 'horizontal',
  isAttached = false,
  groupStyle,
}: ToolbarProps): React.ReactElement {
  const size = useControlSize(explicitSize, 'md');
  return (
    <Row
      id={id}
      role="toolbar"
      ariaLabel={ariaLabel}
      gapPx={isAttached ? 0 : 10}
      align="center"
      className={className}
      style={composeStyles(
        {
          layout: {
            direction: orientation === 'vertical' ? 'column' : 'row',
            minHeight: px(CONTROL_SIZES[size].height),
            padding: insets(0),
            flexShrink: 0,
          },
        },
        style,
      )}
    >
      {items
        ? items.map((entry, idx) =>
            entry === 'spacer' ? (
              <Box key={`spacer-${idx}`} style={{ layout: { flexGrow: 1, minWidth: px(8) } }} />
            ) : isToolbarGroup(entry) ? (
              <ToolbarButtonGroup
                key={`group-${idx}`}
                items={entry}
                size={size}
                style={groupStyle}
              />
            ) : (
              <Box
                key={`slot-${idx}`}
                style={{
                  layout: { display: 'inline-flex', alignItems: 'center', minWidth: px(0) },
                }}
              >
                {entry}
              </Box>
            ),
          )
        : children}
    </Row>
  );
}

export const KgxToolbar = Toolbar;

export function ToolbarGroup({
  children,
  heightPx,
  className,
  style,
  size: explicitSize,
}: {
  readonly children: React.ReactNode;
  readonly heightPx?: number;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly size?: ControlSize;
}): React.ReactElement {
  const ctx = useKgxUi();
  const skin = useSkin(toolbarContract.name);
  const size = useControlSize(explicitSize, 'md');
  const height = heightPx ?? CONTROL_SIZES[size].height;
  return (
    <Row
      role="group"
      align="center"
      gapPx={2}
      className={className}
      style={composeStyles(
        skin.style('group', {
          layout: {
            position: 'relative',
            height: px(height),
            minHeight: px(height),
            flexShrink: 0,
            padding: insets(0),
          },
          corners: corners(999, 'round'),
          border: { width: 0.5, style: 'solid', color: colorToken('materialEdge') },
          material: createPersistentBarBackdropMaterial(ctx.theme, ctx.liquidGlass),
        }),
        style,
      )}
    >
      <ButtonGroupContext.Provider value={true}>{children}</ButtonGroupContext.Provider>
      {!ctx.viewport.reducedTransparency && (
        <SkinRim skin={skin} preset="pill" radiusPx={height / 2} opacity={0.55} />
      )}
    </Row>
  );
}
