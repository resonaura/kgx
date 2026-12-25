/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { windowContract } from '@kgx/contracts';
import { colorToken, corners, insets, pct, px, SolidMaterial, type UiStyleSpec } from '@kgx/ir';
import { useSkin } from '../../design/skin.js';
import { useKgxUi } from '../context.js';
import { resolveWindowChrome } from '../../tokens/chrome.js';
import { composeStyles } from '../../styles/sheet.js';
import { Box, Row, Stack, Text } from '../elements.js';
import { WindowControls, type WindowControlsProps } from './files/lights.js';

export interface WindowTitleBarProps {
  readonly title: React.ReactNode;
  readonly titleId?: string;
  readonly controls?: WindowControlsProps;
  readonly icon?: React.ReactNode;
  readonly actions?: React.ReactNode;
  readonly style?: UiStyleSpec;
}

export function WindowTitleBar({
  title,
  titleId,
  controls,
  icon,
  actions,
  style,
}: WindowTitleBarProps) {
  const { windowChrome } = useKgxUi();
  const skin = useSkin(windowContract.name);
  const chrome = resolveWindowChrome(windowChrome, skin.kind('controls') === 'skin');
  const leading = chrome.leading;
  const buttons = controls && <WindowControls {...controls} />;
  const bar = skin.style('titlebar', {
    layout: { height: px(leading ? 44 : 34), padding: insets(0, leading ? 15 : 6), flexShrink: 0 },
    material: new SolidMaterial(colorToken('surfaceSecondary')),
  });
  const caption = skin.style('caption', {
    typography: { weight: 600, size: 14, color: colorToken('textPrimary'), truncate: true },
  });
  return (
    <Row dataKind="window-titlebar" align="center" gapPx={6} style={composeStyles(bar, style)}>
      {leading && buttons}
      {icon}
      <Box
        id={titleId}
        style={{ layout: { flexGrow: 1, minWidth: px(0), flexShrink: 1, overflow: 'hidden' } }}
      >
        {typeof title === 'string' || typeof title === 'number' ? (
          <Text style={composeStyles({ typography: bar.typography }, caption)}>{title}</Text>
        ) : (
          title
        )}
      </Box>
      {actions}
      {!leading && buttons}
    </Row>
  );
}

export interface WindowProps extends Omit<WindowTitleBarProps, 'style'> {
  readonly children?: React.ReactNode;
  readonly footer?: React.ReactNode;
  readonly toolbar?: React.ReactNode;
  readonly style?: UiStyleSpec;
  readonly titleBarStyle?: UiStyleSpec;
  readonly height?: number;
  readonly 'aria-label'?: string;
}

/** In-app frame. The owner maps control callbacks to the host or its own workspace state. */
export function Window({
  children,
  toolbar,
  footer,
  style,
  titleBarStyle,
  height,
  'aria-label': label,
  ...bar
}: WindowProps) {
  const skin = useSkin(windowContract.name);
  const autoId = React.useId();
  const titleId = bar.titleId ?? autoId;
  const frame = skin.style(
    'frame',
    {
      layout: {
        width: pct(100),
        minWidth: px(0),
        minHeight: px(0),
        overflow: 'hidden',
        ...(height === undefined ? {} : { height: px(height) }),
      },
      corners: corners(17, 'superellipse', 1.4),
      material: new SolidMaterial(colorToken('surface')),
      border: { width: 1, color: colorToken('materialEdge') },
      shadows: [{ offsetX: 0, offsetY: 6, blurRadius: 24, color: colorToken('materialShadow') }],
    },
    ['frame', 'surface'],
  );
  const frameUsesBackdrop = frame.material?.kind === 'backdrop';
  return (
    <Stack
      dataKind="window-frame"
      role="group"
      ariaLabel={label}
      ariaLabelledBy={label ? undefined : titleId}
      gapPx={0}
      style={composeStyles(frame, style)}
    >
      <WindowTitleBar {...bar} titleId={titleId} style={titleBarStyle} />
      {toolbar}
      <Stack
        gapPx={0}
        style={{
          layout: {
            minWidth: px(0),
            minHeight: px(0),
            flexGrow: 1,
            flexShrink: 1,
            overflow: 'hidden',
          },
          ...(frameUsesBackdrop ? {} : { material: new SolidMaterial(colorToken('surface')) }),
        }}
      >
        {children}
      </Stack>
      {footer}
    </Stack>
  );
}
