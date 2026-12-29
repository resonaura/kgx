/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  pct,
  px,
  rgba,
  SolidMaterial,
  type ColorValue,
  type UiStyleSpec,
} from '@kgx/ir';
import { Box, KgxIcon, Pressable, Text } from '@kgx/ui';
import type { WidgetConfigValue, WidgetRenderContext } from '../sdk/types.js';
import { useTranslation } from '../../locale/i18n.js';

/** Deep-link region inside a widget. Small widgets use one; medium/large/XL support multiple. */
export function WidgetLink({
  context,
  uri,
  label,
  style,
  children,
}: {
  readonly context: Pick<WidgetRenderContext, 'openDeepLink' | 'surface'>;
  readonly uri?: string;
  readonly label: string;
  readonly style?: UiStyleSpec;
  readonly children: React.ReactNode;
}): React.ReactElement {
  if (context.surface === 'gallery') {
    return (
      <Box
        style={{
          layout: { display: 'flex', direction: 'column', padding: insets(0), ...style?.layout },
          ...style,
        }}
      >
        {children}
      </Box>
    );
  }
  return (
    <Pressable
      ariaLabel={label}
      stopPropagation
      onActivate={() => context.openDeepLink(uri)}
      style={{
        layout: { display: 'flex', direction: 'column', padding: insets(0), ...style?.layout },
        material: new SolidMaterial(rgba(0, 0, 0, 0)),
        ...style,
      }}
    >
      {children}
    </Pressable>
  );
}

/** Interactive widget button invoking a background Action Intent without launching the host app. */
export function WidgetButton({
  context,
  intentId,
  payload,
  label,
  disabled,
  style,
  children,
}: {
  readonly context: Pick<WidgetRenderContext, 'runIntent' | 'surface'>;
  readonly intentId: string;
  readonly payload?: Readonly<Record<string, WidgetConfigValue>>;
  readonly label: string;
  readonly disabled?: boolean;
  readonly style?: UiStyleSpec;
  readonly children: React.ReactNode;
}): React.ReactElement {
  const [busy, setBusy] = React.useState(false);
  const baseStyle: UiStyleSpec = {
    layout: {
      display: 'flex',
      direction: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: px(4),
      padding: insets(4, 8),
      ...style?.layout,
    },
    corners: corners(8, 'superellipse', 1.4),
    material: new SolidMaterial(colorToken('textPrimary', 0.1)),
    ...style,
  };
  if (context.surface === 'gallery') {
    return <Box style={baseStyle}>{children}</Box>;
  }
  return (
    <Pressable
      ariaLabel={label}
      disabled={disabled || busy}
      stopPropagation
      onActivate={() => {
        if (busy) return;
        setBusy(true);
        void context.runIntent(intentId, payload).finally(() => setBusy(false));
      }}
      style={{
        ...baseStyle,
        states: { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.18)) } },
      }}
    >
      {children}
    </Pressable>
  );
}

/** Interactive widget checkbox/toggle invoking a background Action Intent without opening the app. */
export function WidgetToggle({
  context,
  checked,
  intentId,
  payload,
  label,
  accentColor,
  monochrome = false,
}: {
  readonly context: Pick<WidgetRenderContext, 'runIntent' | 'surface' | 'renderingMode'>;
  readonly checked: boolean;
  readonly intentId: string;
  readonly payload?: Readonly<Record<string, WidgetConfigValue>>;
  readonly label: string;
  readonly accentColor?: ColorValue;
  readonly monochrome?: boolean;
}): React.ReactElement {
  const [busy, setBusy] = React.useState(false);
  const mono = monochrome || context.renderingMode === 'monochrome';
  const activeFill = accentColor ?? colorToken('accent');
  const fill = checked ? (mono ? colorToken('textPrimary', 0.78) : activeFill) : rgba(0, 0, 0, 0);
  const ring = checked
    ? fill
    : mono
      ? colorToken('textSecondary', 0.55)
      : colorToken('textMuted', 0.65);

  const boxStyle: UiStyleSpec = {
    layout: {
      width: px(16),
      height: px(16),
      padding: insets(0),
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    corners: corners(8, 'round'),
    material: new SolidMaterial(fill),
    border: { width: 1.5, style: 'solid', color: ring },
  };
  const mark = checked ? (
    <KgxIcon
      name="check"
      size={9.5}
      strokeWidth={3.2}
      color={mono ? colorToken('surface') : rgba(255, 255, 255)}
    />
  ) : null;
  if (context.surface === 'gallery') {
    return <Box style={boxStyle}>{mark}</Box>;
  }
  return (
    <Pressable
      role="checkbox"
      ariaLabel={label}
      ariaChecked={checked}
      disabled={busy}
      stopPropagation
      onActivate={() => {
        if (busy) return;
        setBusy(true);
        void context.runIntent(intentId, payload).finally(() => setBusy(false));
      }}
      style={boxStyle}
    >
      {mark}
    </Pressable>
  );
}

interface ErrorBoundaryProps {
  readonly widgetName: string;
  readonly resetKey: string;
  readonly children: React.ReactNode;
}

interface ErrorBoundaryState {
  readonly failed: boolean;
  readonly message: string;
}

function Unavailable(): React.ReactElement {
  return <>{useTranslation()('Widget unavailable')}</>;
}

/** Isolates widget render exceptions so a faulty widget never freezes or crashes the shell. */
export class WidgetErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { failed: false, message: '' };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      failed: true,
      message: error instanceof Error ? error.message : String(error),
    };
  }

  override componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (this.state.failed && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ failed: false, message: '' });
    }
  }

  override render(): React.ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <Box
        dataKind="widget-fallback"
        style={{
          layout: {
            display: 'flex',
            direction: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: px(6),
            width: pct(100),
            height: pct(100),
            padding: insets(14),
          },
        }}
      >
        <KgxIcon name="alert-triangle" size={20} color={colorToken('textMuted')} />
        <Text size={12} weight={600} tone="primary" style={{ typography: { align: 'center' } }}>
          {this.props.widgetName}
        </Text>
        <Text size={10.5} tone="muted" style={{ typography: { align: 'center', maxLines: 2 } }}>
          <Unavailable />
        </Text>
      </Box>
    );
  }
}
