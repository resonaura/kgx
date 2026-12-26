/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  corners,
  insets,
  pct,
  px,
  SolidMaterial,
  transparentColor,
  type UiStyleSpec,
} from '@kgx/ir';
import { resolveWindowColors } from '../../tokens/window.js';
import { useKgxUi } from '../context.js';
import { composeStyles } from '../../styles/sheet.js';
import { Row, Stack, Pressable, Text } from '../elements.js';
import { KgxIcon } from '../icons/lucide.js';
import { NavigationSidebar, type NavigationSidebarProps } from './sidebar.js';

export interface SidebarLayoutProps {
  readonly sidebar?: NavigationSidebarProps;
  readonly height?: number;
  readonly style?: UiStyleSpec;
  readonly toolbar?: (toggle: React.ReactNode) => React.ReactNode;
  readonly children?: React.ReactNode;
}

/** A window split with a transparent sidebar region and a separately painted detail pane. */
export function SidebarLayout({ sidebar, toolbar, children, height, style }: SidebarLayoutProps) {
  const { theme, design } = useKgxUi();
  const framed = design?.resolved.component('window').slot('frame').state === 'bound';
  const colors = resolveWindowColors(theme);
  const [width, setWidth] = React.useState(830);
  const [reveal, toggle] = React.useState(false);
  const compact = width < 620;
  const visible = sidebar && (!compact || reveal);
  const trigger =
    compact && sidebar ? (
      <Pressable
        ariaLabel="Show sidebar"
        onActivate={() => toggle(true)}
        style={{
          // A browser lets a picture shrink to nothing in a row that is short of room.
          layout: { padding: insets(4), width: px(25), flexShrink: 0 },
          material: new SolidMaterial(transparentColor),
        }}
      >
        <KgxIcon name="panel-left" size={17} />
      </Pressable>
    ) : null;
  return (
    <Row
      align="stretch"
      gapPx={0}
      onLayout={(size) => setWidth(size.width)}
      style={composeStyles(
        {
          layout: {
            width: pct(100),
            minWidth: px(0),
            height: height === undefined ? pct(100) : px(height),
            overflow: 'hidden',
          },
          material: new SolidMaterial(
            visible && sidebar.backdrop ? transparentColor : colors.content,
          ),
          corners: framed ? corners(theme.palette.radii.panel) : corners(17, 'superellipse', 1.4),
          border: { width: 1, style: 'solid', color: colors.windowBorder },
        },
        style,
      )}
    >
      {sidebar && visible && (
        <NavigationSidebar
          {...sidebar}
          width={compact ? width : (sidebar.width ?? (width < 840 ? 166 : 224))}
          onSelectionChange={(id) => {
            sidebar.onSelectionChange?.(id);
            toggle(false);
          }}
          header={
            compact ? (
              <Row>
                {sidebar.header}
                <Pressable ariaLabel="Hide sidebar" onActivate={() => toggle(false)}>
                  <Text>Done</Text>
                </Pressable>
              </Row>
            ) : (
              sidebar.header
            )
          }
        />
      )}
      <Stack
        gapPx={0}
        style={{
          layout: {
            display: compact && visible ? 'none' : 'flex',
            flexGrow: 1,
            minWidth: px(0),
            width: px(0),
            minHeight: px(0),
          },
          material: sidebar?.backdrop ? new SolidMaterial(colors.content) : undefined,
          ...(sidebar && visible && !compact
            ? {
                border: {
                  width: 0,
                  style: 'solid',
                  color: colors.sidebarBorder,
                  sides: { left: { width: 1, color: colors.sidebarBorder } },
                },
              }
            : {}),
        }}
      >
        {toolbar ? toolbar(trigger) : trigger}
        {children}
      </Stack>
    </Row>
  );
}
