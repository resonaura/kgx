/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, type UiStyleSpec } from '@kgx/ir';
import {
  Box,
  Card,
  KgxSpinner,
  NumberValue,
  ProgressBar,
  Row,
  Stack,
  Text,
  TrendChip,
  composeStyles,
  type TrendDirection,
} from '@kgx/ui';
import { KgxChart } from '../kgx-chart.js';

export interface KPIProps {
  readonly id?: string;
  readonly title?: string;
  readonly label?: string;
  readonly value?: number | string;
  readonly prefix?: string;
  readonly suffix?: string;
  readonly unit?: string;
  readonly change?: number | string;
  readonly trend?: TrendDirection;
  readonly subtitle?: string;
  readonly sparkline?: readonly number[];
  readonly progress?: number;
  readonly progressLabel?: string;
  readonly variant?: 'plain' | 'glass';
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function KPIRoot({
  id,
  title,
  label,
  value,
  prefix,
  suffix,
  unit,
  change,
  trend,
  subtitle,
  sparkline,
  progress,
  progressLabel,
  variant = 'plain',
  className,
  style,
  children,
}: KPIProps): React.ReactElement {
  const heading = title ?? label;
  const computedTrend: TrendDirection | undefined =
    trend ??
    (typeof change === 'number'
      ? change > 0
        ? 'up'
        : change < 0
          ? 'down'
          : 'neutral'
      : undefined);

  return (
    <Card
      id={id}
      variant={variant}
      paddingPx={16}
      radiusPx={18}
      className={className}
      style={composeStyles({ layout: { width: pct(100), gap: px(8) } }, style)}
    >
      {children ?? (
        <>
          <Row justify="between" align="center" style={{ layout: { width: pct(100) } }}>
            {heading && <KPILabel>{heading}</KPILabel>}
            {change !== undefined && <KPITrend value={change} direction={computedTrend} />}
          </Row>
          {value !== undefined && (
            <KPIValue value={value} prefix={prefix} suffix={suffix ?? unit} />
          )}
          {sparkline && sparkline.length > 1 && <KPISparkline values={sparkline} />}
          {progress !== undefined && (
            <Stack gapPx={4} style={{ layout: { width: pct(100) } }}>
              {progressLabel && (
                <Text size={11.5} tone="muted">
                  {progressLabel}
                </Text>
              )}
              <ProgressBar value={progress} size="sm" />
            </Stack>
          )}
          {subtitle && <KPIFooter>{subtitle}</KPIFooter>}
        </>
      )}
    </Card>
  );
}

function KPILabel({ children }: { readonly children?: React.ReactNode }): React.ReactElement {
  return (
    <Text size={12.5} weight={600} tone="muted">
      {children}
    </Text>
  );
}

function KPIValue({
  value,
  prefix,
  suffix,
}: {
  readonly value: number | string;
  readonly prefix?: string;
  readonly suffix?: string;
}): React.ReactElement {
  if (typeof value === 'number') {
    return (
      <Row gapPx={4} align="end">
        <NumberValue value={value} locale="en-US">
          {prefix ? <NumberValue.Prefix>{prefix}</NumberValue.Prefix> : null}
          {suffix ? <NumberValue.Suffix>{suffix}</NumberValue.Suffix> : null}
        </NumberValue>
      </Row>
    );
  }
  return (
    <Text size={24} weight={700}>
      {`${prefix ?? ''}${value}${suffix ? ` ${suffix}` : ''}`}
    </Text>
  );
}

function KPITrend({
  value,
  direction = 'neutral',
}: {
  readonly value: number | string;
  readonly direction?: TrendDirection;
}): React.ReactElement {
  const formatted = typeof value === 'number' ? `${value > 0 ? '+' : ''}${value}%` : value;
  return (
    <TrendChip trend={direction} size="sm">
      {formatted}
    </TrendChip>
  );
}

function KPISparkline({
  values,
  height = 42,
}: {
  readonly values: readonly number[];
  readonly height?: number;
}): React.ReactElement {
  return (
    <Box style={{ layout: { width: pct(100), height: px(height) } }}>
      <KgxChart
        kind="sparkline"
        height={height}
        interactive={false}
        showGrid={false}
        showLegend={false}
        series={[
          {
            id: 'spark',
            name: 'Trend',
            data: values.map((y, x) => ({ x, y })),
          },
        ]}
      />
    </Box>
  );
}

function KPIFooter({ children }: { readonly children?: React.ReactNode }): React.ReactElement {
  return (
    <Text size={12} tone="muted">
      {children}
    </Text>
  );
}

export const KPI = Object.assign(KPIRoot, {
  Header: Row,
  Label: KPILabel,
  Value: KPIValue,
  Trend: KPITrend,
  Sparkline: KPISparkline,
  Footer: KPIFooter,
});

function KPIGroupRoot({
  gapPx = 12,
  className,
  style,
  children,
}: {
  readonly gapPx?: number;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Row
      gapPx={gapPx}
      wrap
      align="stretch"
      className={className}
      dataKind="kpi-group"
      style={composeStyles({ layout: { width: pct(100) } }, style)}
    >
      {children}
    </Row>
  );
}

export const KPIGroup = Object.assign(KPIGroupRoot, {
  Item: KPI,
});

export interface WidgetProps {
  readonly id?: string;
  readonly title?: string;
  readonly subtitle?: string;
  readonly actions?: React.ReactNode;
  readonly footer?: React.ReactNode;
  readonly isLoading?: boolean;
  readonly error?: string;
  readonly variant?: 'plain' | 'glass';
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function WidgetRoot({
  id,
  title,
  subtitle,
  actions,
  footer,
  isLoading = false,
  error,
  variant = 'plain',
  className,
  style,
  children,
}: WidgetProps): React.ReactElement {
  return (
    <Card
      id={id}
      variant={variant}
      paddingPx={18}
      radiusPx={20}
      className={className}
      style={composeStyles({ layout: { width: pct(100), gap: px(12) } }, style)}
    >
      {(title || subtitle || actions) && (
        <WidgetHeader>
          <Stack gapPx={2}>
            {title && <WidgetTitle>{title}</WidgetTitle>}
            {subtitle && <WidgetSubtitle>{subtitle}</WidgetSubtitle>}
          </Stack>
          {actions && <WidgetActions>{actions}</WidgetActions>}
        </WidgetHeader>
      )}
      {isLoading ? (
        <Row
          justify="center"
          align="center"
          style={{ layout: { padding: insets(24), width: pct(100) } }}
        >
          <KgxSpinner size="md" label="Loading widget" />
        </Row>
      ) : error ? (
        <Box
          style={{
            layout: { padding: insets(10, 12), width: pct(100) },
            material: new SolidMaterial(colorToken('surfaceSecondary')),
            corners: corners(10),
          }}
        >
          <Text size={13} tone="critical">
            {error}
          </Text>
        </Box>
      ) : (
        <WidgetBody>{children}</WidgetBody>
      )}
      {footer && <WidgetFooter>{footer}</WidgetFooter>}
    </Card>
  );
}

function WidgetHeader({ children }: { readonly children?: React.ReactNode }): React.ReactElement {
  return (
    <Row justify="between" align="center" style={{ layout: { width: pct(100) } }}>
      {children}
    </Row>
  );
}

function WidgetTitle({ children }: { readonly children?: React.ReactNode }): React.ReactElement {
  return (
    <Text size={15} weight={600}>
      {children}
    </Text>
  );
}

function WidgetSubtitle({ children }: { readonly children?: React.ReactNode }): React.ReactElement {
  return (
    <Text size={12.5} tone="muted">
      {children}
    </Text>
  );
}

function WidgetActions({ children }: { readonly children?: React.ReactNode }): React.ReactElement {
  return (
    <Row gapPx={6} align="center">
      {children}
    </Row>
  );
}

function WidgetBody({ children }: { readonly children?: React.ReactNode }): React.ReactElement {
  return (
    <Stack gapPx={10} style={{ layout: { width: pct(100) } }}>
      {children}
    </Stack>
  );
}

function WidgetFooter({ children }: { readonly children?: React.ReactNode }): React.ReactElement {
  return (
    <Row
      justify="between"
      align="center"
      style={{ layout: { width: pct(100), padding: insets(4, 0, 0, 0) } }}
    >
      {children}
    </Row>
  );
}

export const Widget = Object.assign(WidgetRoot, {
  Header: WidgetHeader,
  Title: WidgetTitle,
  Subtitle: WidgetSubtitle,
  Actions: WidgetActions,
  Body: WidgetBody,
  Footer: WidgetFooter,
});
