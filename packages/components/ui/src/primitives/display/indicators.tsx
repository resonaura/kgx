/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, type UiStyleSpec } from '@kgx/ir';
import { composeStyles } from '../../styles/sheet.js';
import { Box, Image, Row, Stack, Text } from '../elements.js';
import { KgxIcon } from '../icons/lucide.js';
import type { IconSource } from '../icons/types.js';
import { Button, type ButtonProps } from '../kit/button.js';
import { Meter } from '../feedback/meter.js';
import { ProgressBar, ProgressCircle } from '../feedback/progress.js';
import { KgxSpinner } from '../spinner.js';
import {
  Dropdown,
  DropdownItem,
  DropdownMenu,
  DropdownPopover,
  DropdownTrigger,
} from '../collection/dropdown.js';
import {
  EmptyState,
  EmptyStateContent,
  EmptyStateDescription,
  EmptyStateHeader,
  EmptyStateMedia,
  EmptyStateTitle,
} from '../pro/display/pressable-actionbar.js';
import { normalizeSystemIcon } from '../layout/style-context.js';
import { useSay } from '../provider/language.js';

export type GaugeStyle =
  | 'linearCapacity'
  | 'accessoryLinear'
  | 'accessoryLinearCapacity'
  | 'accessoryCircular'
  | 'accessoryCircularCapacity';

/** Range gauge displaying current value and optional bounds via `Meter` or centered circular ring. */
export function Gauge({
  value,
  min = 0,
  max = 100,
  label,
  currentValueLabel,
  minimumValueLabel,
  maximumValueLabel,
  gaugeStyle = 'linearCapacity',
  color = 'accent',
  className,
  style,
}: {
  readonly value: number;
  readonly min?: number;
  readonly max?: number;
  readonly label?: React.ReactNode;
  readonly currentValueLabel?: React.ReactNode;
  readonly minimumValueLabel?: React.ReactNode;
  readonly maximumValueLabel?: React.ReactNode;
  readonly gaugeStyle?: GaugeStyle;
  readonly color?: 'default' | 'accent' | 'success' | 'warning' | 'danger';
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const span = max - min;
  const pctValue = span > 0 ? Math.max(0, Math.min(100, ((value - min) / span) * 100)) : 0;
  if (gaugeStyle === 'accessoryCircular' || gaugeStyle === 'accessoryCircularCapacity') {
    return (
      <Stack align="center" gapPx={5} className={className} dataKind="gauge" style={style}>
        <Box
          style={{
            layout: {
              position: 'relative',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: px(56),
              height: px(56),
            },
          }}
        >
          <ProgressCircle value={pctValue} color={color} size="lg" />
          <Box
            style={{
              layout: {
                position: 'absolute',
                inset: insets(0),
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              },
              pointerEvents: 'none',
            }}
          >
            <Text mono size={12.5} weight={700} tone="primary">
              {currentValueLabel ?? `${Math.round(value)}`}
            </Text>
          </Box>
        </Box>
        {label !== undefined && (
          <Text size={11.5} weight={500} tone="muted">
            {label}
          </Text>
        )}
      </Stack>
    );
  }
  if (gaugeStyle === 'accessoryLinear' || gaugeStyle === 'accessoryLinearCapacity') {
    return (
      <Row
        align="center"
        gapPx={8}
        className={className}
        dataKind="gauge"
        style={composeStyles({ layout: { width: pct(100) } }, style)}
      >
        <Text mono size={11.5} weight={500} tone="muted">
          {minimumValueLabel ?? min}
        </Text>
        <Box style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
          <Meter value={value} minValue={min} maxValue={max} color={color} />
        </Box>
        <Text mono size={11.5} weight={500} tone="muted">
          {maximumValueLabel ?? max}
        </Text>
      </Row>
    );
  }
  return (
    <Stack
      gapPx={5}
      className={className}
      dataKind="gauge"
      style={composeStyles({ layout: { width: pct(100) } }, style)}
    >
      <Row justify="between" align="center" style={{ layout: { width: pct(100) } }}>
        {label !== undefined ? (
          <Text size={12.5} weight={600}>
            {label}
          </Text>
        ) : (
          <Box />
        )}
        <Text mono size={12} weight={600} tone="secondary">
          {currentValueLabel ?? `${Math.round(value)}`}
        </Text>
      </Row>
      <Meter value={value} minValue={min} maxValue={max} color={color} />
      {(minimumValueLabel !== undefined || maximumValueLabel !== undefined) && (
        <Row justify="between" style={{ layout: { width: pct(100) } }}>
          <Text mono size={11} tone="muted">
            {minimumValueLabel ?? min}
          </Text>
          <Text mono size={11} tone="muted">
            {maximumValueLabel ?? max}
          </Text>
        </Row>
      )}
    </Stack>
  );
}

/** Determinate or indeterminate progress view composing `ProgressBar`, `ProgressCircle`, and `KgxSpinner`. */
export function ProgressView({
  value,
  total = 100,
  label,
  progressViewStyle = 'linear',
  className,
  style,
}: {
  readonly value?: number;
  readonly total?: number;
  readonly label?: React.ReactNode;
  readonly progressViewStyle?: 'linear' | 'circular';
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const normalized = value !== undefined && total > 0 ? (value / total) * 100 : undefined;
  if (progressViewStyle === 'circular') {
    return (
      <Row align="center" gapPx={8} className={className} style={style}>
        {normalized === undefined ? (
          <KgxSpinner size="sm" />
        ) : (
          <ProgressCircle value={normalized} size="md" />
        )}
        {label !== undefined && (
          <Text size={13} tone="secondary">
            {label}
          </Text>
        )}
      </Row>
    );
  }
  return (
    <Stack
      gapPx={4}
      className={className}
      style={composeStyles({ layout: { width: pct(100) } }, style)}
    >
      {label !== undefined && (
        <Text size={12.5} tone="secondary">
          {label}
        </Text>
      )}
      <ProgressBar value={normalized} isIndeterminate={normalized === undefined} />
    </Stack>
  );
}

export interface ActionMenuItem {
  readonly id: string;
  readonly label: string;
  readonly icon?: IconSource;
  readonly destructive?: boolean;
  readonly disabled?: boolean;
  readonly onAction?: () => void;
}

/** Action menu button delegating popup behavior and keyboard selection to `Dropdown`. */
export function Menu({
  label,
  icon,
  items,
  variant = 'outline',
  size = 'md',
}: {
  readonly label: React.ReactNode;
  readonly icon?: IconSource;
  readonly items: readonly ActionMenuItem[];
  readonly variant?: ButtonProps['variant'];
  readonly size?: ButtonProps['size'];
}): React.ReactElement {
  return (
    <Dropdown>
      <DropdownTrigger>
        <Button
          size={size}
          variant={variant}
          icon={icon ? <KgxIcon icon={normalizeSystemIcon(icon)} size={14} /> : undefined}
        >
          <Row align="center" gapPx={5}>
            <Text size={13}>{label}</Text>
            <KgxIcon name="chevron-down" size={13} />
          </Row>
        </Button>
      </DropdownTrigger>
      <DropdownPopover>
        <DropdownMenu
          onAction={(k) => {
            const found = items.find((i) => i.id === k);
            found?.onAction?.();
          }}
        >
          {items.map((item) => (
            <DropdownItem
              key={item.id}
              id={item.id}
              isDisabled={item.disabled}
              variant={item.destructive ? 'danger' : 'default'}
            >
              <Row align="center" gapPx={8}>
                {item.icon !== undefined && (
                  <KgxIcon icon={normalizeSystemIcon(item.icon)} size={14} />
                )}
                <Text size={13}>{item.label}</Text>
              </Row>
            </DropdownItem>
          ))}
        </DropdownMenu>
      </DropdownPopover>
    </Dropdown>
  );
}

/** Share trigger invoking Web Share API when supported and falling back to clipboard copy. */
export function ShareLink({
  item,
  subject,
  label: ownLabel,
  variant = 'outline',
  size = 'sm',
  onShared,
}: {
  readonly item: string;
  readonly subject?: string;
  readonly label?: React.ReactNode;
  readonly variant?: ButtonProps['variant'];
  readonly size?: ButtonProps['size'];
  readonly onShared?: (method: 'web-share' | 'clipboard') => void;
}): React.ReactElement {
  const t = useSay();
  const label = ownLabel ?? t('Share');
  const [copied, setCopied] = React.useState(false);

  const handleShare = () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      void navigator.share({ title: subject, url: item }).then(
        () => onShared?.('web-share'),
        () => {
          void copyFallback();
        },
      );
      return;
    }
    void copyFallback();
  };

  const copyFallback = async () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(item);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
    onShared?.('clipboard');
  };

  return (
    <Button
      size={size}
      variant={variant}
      icon={<KgxIcon name={copied ? 'check' : 'share'} size={14} />}
      onPress={handleShare}
    >
      {copied ? t('Copied link') : label}
    </Button>
  );
}

/** Compact circular help button matching macOS inspector/dialog help triggers. */
export function HelpLink({
  'aria-label': ownAriaLabel,
  onPress,
}: {
  readonly 'aria-label'?: string;
  readonly onPress?: () => void;
}): React.ReactElement {
  const t = useSay();
  const ariaLabel = ownAriaLabel ?? t('Help');
  return (
    <Button
      size="sm"
      variant="outline"
      isIconOnly
      aria-label={ariaLabel}
      onPress={onPress}
      style={{ corners: corners(999, 'round'), layout: { width: px(24), height: px(24) } }}
    >
      <Text size={12} weight={700}>
        ?
      </Text>
    </Button>
  );
}

export type AsyncImagePhase =
  | { readonly status: 'empty' }
  | { readonly status: 'loading' }
  | { readonly status: 'success'; readonly src: string }
  | { readonly status: 'failure' };

/** Asynchronous image loader exposing `loading`, `success`, and `failure` phases cleanly. */
export function AsyncImage({
  src,
  alt = '',
  width = 160,
  height = 120,
  children,
}: {
  readonly src?: string;
  readonly alt?: string;
  readonly width?: number;
  readonly height?: number;
  readonly children?: (phase: AsyncImagePhase) => React.ReactNode;
}): React.ReactElement {
  const [phase, setPhase] = React.useState<AsyncImagePhase>(
    src ? { status: 'loading' } : { status: 'empty' },
  );

  React.useEffect(() => {
    if (!src) {
      setPhase({ status: 'empty' });
      return undefined;
    }
    if (typeof window === 'undefined' || typeof window.Image !== 'function') {
      setPhase({ status: 'success', src });
      return undefined;
    }
    setPhase({ status: 'loading' });
    const img = new window.Image();
    let cancelled = false;
    img.onload = () => {
      if (!cancelled) setPhase({ status: 'success', src });
    };
    img.onerror = () => {
      if (!cancelled) setPhase({ status: 'failure' });
    };
    img.src = src;
    return () => {
      cancelled = true;
    };
  }, [src]);

  if (children) return <>{children(phase)}</>;
  if (phase.status === 'success') {
    return (
      <Image
        src={phase.src}
        alt={alt}
        style={{ layout: { width: px(width), height: px(height) }, corners: corners(10) }}
      />
    );
  }
  return (
    <Row
      align="center"
      justify="center"
      style={{
        layout: { width: px(width), height: px(height) },
        material: new SolidMaterial(colorToken('surfaceSecondary')),
        corners: corners(10),
      }}
    >
      {phase.status === 'loading' ? (
        <KgxSpinner size="sm" />
      ) : (
        <KgxIcon name={phase.status === 'failure' ? 'warning' : 'file'} size={20} />
      )}
    </Row>
  );
}

/** Structured placeholder view built over `EmptyState` for empty lists, search misses, or missing permissions. */
export function ContentUnavailableView({
  title,
  systemImage = 'search',
  description,
  actions,
  className,
  style,
}: {
  readonly title: React.ReactNode;
  readonly systemImage?: IconSource;
  readonly description?: React.ReactNode;
  readonly actions?: React.ReactNode;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  return (
    <EmptyState variant="outline" className={className} style={style}>
      <EmptyStateMedia>
        <KgxIcon icon={normalizeSystemIcon(systemImage)} size={28} />
      </EmptyStateMedia>
      <EmptyStateHeader>
        <EmptyStateTitle>{title}</EmptyStateTitle>
        {description !== undefined && <EmptyStateDescription>{description}</EmptyStateDescription>}
      </EmptyStateHeader>
      {actions !== undefined && <EmptyStateContent>{actions}</EmptyStateContent>}
    </EmptyState>
  );
}
