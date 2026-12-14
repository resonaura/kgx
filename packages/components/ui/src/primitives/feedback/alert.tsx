/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  mixColor,
  px,
  SolidMaterial,
  transparentColor,
  type SemanticColorToken,
  type UiStyleSpec,
} from '@kgx/ir';
import { composeStyles } from '../../styles/sheet.js';
import { useKgxUi } from '../context.js';
import { Box, Row, Stack, Text } from '../elements.js';
import { KgxIcon } from '../icons/lucide.js';

export type AlertStatus = 'default' | 'accent' | 'success' | 'warning' | 'danger';

const AlertStatusContext = React.createContext<AlertStatus>('default');

const STATUS_TOKEN: Readonly<Record<AlertStatus, SemanticColorToken>> = {
  default: 'textSecondary',
  accent: 'accent',
  success: 'success',
  warning: 'warning',
  danger: 'critical',
};

export interface AlertProps {
  readonly id?: string;
  readonly status?: AlertStatus;
  readonly role?: 'alert' | 'status';
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function AlertRoot({
  id,
  status = 'default',
  role,
  className,
  style,
  children,
}: AlertProps): React.ReactElement {
  const { theme } = useKgxUi();
  const tone = STATUS_TOKEN[status];
  const bg =
    status === 'default'
      ? colorToken('surfaceSecondary')
      : mixColor(colorToken('surface'), colorToken(tone), 0.12);
  const borderColor =
    status === 'default'
      ? colorToken('border')
      : mixColor(colorToken('border'), colorToken(tone), 0.35);

  return (
    <AlertStatusContext.Provider value={status}>
      <Row
        id={id}
        role={role ?? (status === 'danger' || status === 'warning' ? 'alert' : 'status')}
        align="start"
        gapPx={12}
        className={className}
        dataKind="alert"
        dataAttrs={{ status }}
        style={composeStyles(
          {
            layout: { padding: insets(12, 14) },
            material: new SolidMaterial(bg),
            corners: corners(theme.palette.radii.card),
            border: { width: 1, style: 'solid', color: borderColor },
          },
          style,
        )}
      >
        {children}
      </Row>
    </AlertStatusContext.Provider>
  );
}

export function AlertIndicator({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const status = React.useContext(AlertStatusContext);
  const tone = STATUS_TOKEN[status];
  const glyph =
    status === 'warning' ? (
      <KgxIcon name="warning" size={16} strokeWidth={1.75} />
    ) : status === 'success' ? (
      <KgxIcon name="success" size={16} strokeWidth={1.75} />
    ) : status === 'danger' ? (
      <KgxIcon name="danger" size={16} strokeWidth={1.75} />
    ) : (
      <KgxIcon name="info" size={16} strokeWidth={1.75} />
    );

  return (
    <Box
      ariaHidden
      className={className}
      dataKind="alert-indicator"
      style={composeStyles(
        {
          layout: {
            display: 'inline-flex',
            alignItems: 'center',
            flexShrink: 0,
            padding: insets(2, 0, 0, 0),
          },
          material: new SolidMaterial(transparentColor),
          typography: { color: colorToken(tone) },
        },
        style,
      )}
    >
      {children ?? glyph}
    </Box>
  );
}

export function AlertContent({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Stack
      gapPx={3}
      className={className}
      dataKind="alert-content"
      style={composeStyles({ layout: { flexGrow: 1, minWidth: px(0) } }, style)}
    >
      {children}
    </Stack>
  );
}

export function AlertTitle({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Text size={13.5} weight={600} tone="primary" className={className} style={style}>
      {children}
    </Text>
  );
}

export function AlertDescription({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Text
      size={13}
      tone="secondary"
      className={className}
      style={composeStyles({ typography: { lineHeight: 1.45 } }, style)}
    >
      {children}
    </Text>
  );
}

export const Alert = Object.assign(AlertRoot, {
  Indicator: AlertIndicator,
  Content: AlertContent,
  Title: AlertTitle,
  Description: AlertDescription,
});
