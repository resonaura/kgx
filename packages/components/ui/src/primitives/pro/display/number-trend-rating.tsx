/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  mixColor,
  SolidMaterial,
  transparentColor,
  type SemanticColorToken,
  type UiStyleSpec,
} from '@kgx/ir';
import type { HostKeyEvent } from '@kgx/host';
import { readingKey, useRtl } from '../../../adaptive/direction.js';
import { composeStyles } from '../../../styles/sheet.js';
import type { ControlSize } from '../../../tokens/controls.js';
import { Box, Pressable, Row, Text } from '../../elements.js';
import { KgxIcon } from '../../icons/lucide.js';
import { useControllable } from '../../kit/controllable.js';
import { useSay } from '../../provider/language.js';

export interface NumberValueProps {
  readonly id?: string;
  readonly value: number;
  readonly formatStyle?: 'decimal' | 'currency' | 'percent' | 'unit';
  readonly currency?: string;
  readonly unit?: string;
  readonly notation?: 'standard' | 'scientific' | 'engineering' | 'compact';
  readonly signDisplay?: 'auto' | 'never' | 'always' | 'exceptZero';
  readonly minimumFractionDigits?: number;
  readonly maximumFractionDigits?: number;
  readonly locale?: string;
  readonly formatOptions?: Intl.NumberFormatOptions;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function NumberValueRoot({
  id,
  value,
  formatStyle,
  currency,
  unit,
  notation,
  signDisplay,
  minimumFractionDigits,
  maximumFractionDigits,
  locale,
  formatOptions,
  className,
  style,
  children,
}: NumberValueProps): React.ReactElement {
  const { formatted, fallbackUnit } = React.useMemo(() => {
    const baseOpts: Intl.NumberFormatOptions = {
      ...(formatStyle && formatStyle !== 'unit' ? { style: formatStyle } : {}),
      ...(currency ? { currency } : {}),
      ...(notation ? { notation } : {}),
      ...(signDisplay ? { signDisplay } : {}),
      ...(minimumFractionDigits !== undefined ? { minimumFractionDigits } : {}),
      ...(maximumFractionDigits !== undefined ? { maximumFractionDigits } : {}),
      ...formatOptions,
    };
    if (unit && (formatStyle === 'unit' || formatStyle === undefined)) {
      try {
        return {
          formatted: new Intl.NumberFormat(locale, { ...baseOpts, style: 'unit', unit }).format(
            value,
          ),
          fallbackUnit: undefined,
        };
      } catch {
        // Non-Intl display unit (e.g. "req/s"): format number with Intl and append unit as suffix.
      }
    }
    try {
      return {
        formatted: new Intl.NumberFormat(locale, baseOpts).format(value),
        fallbackUnit: unit,
      };
    } catch {
      return { formatted: String(value), fallbackUnit: unit };
    }
  }, [
    currency,
    formatOptions,
    formatStyle,
    locale,
    maximumFractionDigits,
    minimumFractionDigits,
    notation,
    signDisplay,
    unit,
    value,
  ]);

  const nodes = React.Children.toArray(children);
  const prefixNodes = nodes.filter((n) => React.isValidElement(n) && n.type === NumberValuePrefix);
  const suffixNodes = nodes.filter((n) => React.isValidElement(n) && n.type === NumberValueSuffix);

  return (
    <Row
      id={id}
      align="end"
      gapPx={3}
      className={className}
      dataKind="number-value"
      style={composeStyles({ layout: { display: 'inline-flex' } }, style)}
    >
      {prefixNodes}
      <Text
        mono
        size={14}
        weight={600}
        tone="primary"
        style={{ typography: { tabularNums: true } }}
      >
        {formatted}
      </Text>
      {suffixNodes}
      {suffixNodes.length === 0 && fallbackUnit && (
        <NumberValueSuffix>{fallbackUnit}</NumberValueSuffix>
      )}
    </Row>
  );
}

export function NumberValuePrefix({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Text size={12.5} tone="muted" className={className} style={style}>
      {children}
    </Text>
  );
}

export function NumberValueSuffix({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Text size={12.5} tone="muted" className={className} style={style}>
      {children}
    </Text>
  );
}

export const NumberValue = Object.assign(NumberValueRoot, {
  Prefix: NumberValuePrefix,
  Suffix: NumberValueSuffix,
});

export type TrendDirection = 'up' | 'down' | 'neutral';

const TrendContext = React.createContext<{
  readonly trend: TrendDirection;
  readonly size: ControlSize;
}>({
  trend: 'neutral',
  size: 'md',
});

export interface TrendChipProps {
  readonly id?: string;
  readonly trend?: TrendDirection;
  readonly size?: ControlSize;
  readonly variant?: 'soft' | 'solid' | 'outline';
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function TrendChipRoot({
  id,
  trend = 'neutral',
  size = 'md',
  variant = 'soft',
  className,
  style,
  children,
}: TrendChipProps): React.ReactElement {
  const toneToken: SemanticColorToken =
    trend === 'up' ? 'success' : trend === 'down' ? 'critical' : 'textSecondary';
  const fg =
    variant === 'solid'
      ? colorToken(
          trend === 'up' ? 'successForeground' : trend === 'down' ? 'criticalForeground' : 'card',
        )
      : colorToken(toneToken);
  const bg =
    variant === 'solid'
      ? colorToken(toneToken)
      : variant === 'outline'
        ? transparentColor
        : mixColor(colorToken('surface'), colorToken(toneToken), 0.14);
  const padY = size === 'lg' ? 4 : size === 'sm' ? 1 : 2;
  const padX = size === 'lg' ? 10 : size === 'sm' ? 6 : 8;
  const fontSize = size === 'lg' ? 13 : size === 'sm' ? 11 : 12;

  return (
    <TrendContext.Provider value={{ trend, size }}>
      <Row
        id={id}
        gapPx={4}
        align="center"
        className={className}
        dataKind="trend-chip"
        dataAttrs={{ trend, variant }}
        style={composeStyles(
          {
            layout: { display: 'inline-flex', padding: insets(padY, padX), flexShrink: 0 },
            material: new SolidMaterial(bg),
            corners: corners(999, 'round'),
            border:
              variant === 'outline'
                ? { width: 1, style: 'solid', color: fg }
                : { width: 0, style: 'none', color: transparentColor },
            typography: {
              fontFamily: 'mono',
              size: fontSize,
              weight: 600,
              color: fg,
              tabularNums: true,
            },
          },
          style,
        )}
      >
        {typeof children === 'string' || typeof children === 'number' ? (
          <>
            <TrendChipIndicator />
            <Text mono size={fontSize} weight={600} style={{ typography: { color: fg } }}>
              {children}
            </Text>
          </>
        ) : (
          children
        )}
      </Row>
    </TrendContext.Provider>
  );
}

export function TrendChipIndicator({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const { trend, size } = React.useContext(TrendContext);
  const dim = size === 'lg' ? 14 : size === 'sm' ? 11 : 12;
  const iconName = trend === 'up' ? 'trending-up' : trend === 'down' ? 'trending-down' : 'minus';
  return (
    <Box ariaHidden className={className} style={style}>
      {children ?? <KgxIcon name={iconName} size={dim} strokeWidth={1.8} />}
    </Box>
  );
}

export function TrendChipPrefix({
  children,
}: {
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return <Box>{children}</Box>;
}

export function TrendChipSuffix({
  children,
}: {
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return <Box>{children}</Box>;
}

export const TrendChip = Object.assign(TrendChipRoot, {
  Indicator: TrendChipIndicator,
  Prefix: TrendChipPrefix,
  Suffix: TrendChipSuffix,
});

export interface RatingItemRenderProps {
  readonly index: number;
  readonly isActive: boolean;
  readonly isPartial: boolean;
  readonly partialPercent: number;
  readonly isDisabled: boolean;
}

interface RatingCtx {
  readonly value: number;
  readonly hovered: number | null;
  readonly setHovered: (val: number | null) => void;
  readonly select: (val: number) => void;
  readonly size: ControlSize;
  readonly isReadOnly: boolean;
  readonly isDisabled: boolean;
  readonly max: number;
  readonly icon?: React.ReactNode | ((state: RatingItemRenderProps) => React.ReactNode);
}

const RatingContext = React.createContext<RatingCtx | null>(null);

export interface RatingProps {
  readonly id?: string;
  readonly value?: number;
  readonly defaultValue?: number;
  readonly onValueChange?: (value: number) => void;
  readonly maxValue?: number;
  readonly size?: ControlSize;
  readonly isReadOnly?: boolean;
  readonly isDisabled?: boolean;
  readonly icon?: React.ReactNode | ((state: RatingItemRenderProps) => React.ReactNode);
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function RatingRoot({
  id,
  value: controlledValue,
  defaultValue = 0,
  onValueChange,
  maxValue = 5,
  size = 'md',
  isReadOnly = false,
  isDisabled = false,
  icon,
  'aria-label': ownAriaLabel,
  className,
  style,
  children,
}: RatingProps): React.ReactElement {
  const t = useSay();
  const ariaLabel = ownAriaLabel ?? t('Rating');
  const [value, setValue] = useControllable(controlledValue, defaultValue, onValueChange);
  const [hovered, setHovered] = React.useState<number | null>(null);

  const select = (next: number) => {
    if (isDisabled || isReadOnly) return;
    setValue(Math.max(0, Math.min(maxValue, next)));
  };

  return (
    <RatingContext.Provider
      value={{
        value,
        hovered,
        setHovered,
        select,
        size,
        isReadOnly,
        isDisabled,
        max: maxValue,
        icon,
      }}
    >
      <Row
        id={id}
        role="radiogroup"
        ariaLabel={ariaLabel}
        gapPx={4}
        align="center"
        className={className}
        dataKind="rating"
        onPointerLeave={() => setHovered(null)}
        style={composeStyles(
          { layout: { display: 'inline-flex' }, opacity: isDisabled ? 0.45 : 1 },
          style,
        )}
      >
        {children ?? Array.from({ length: maxValue }, (_, i) => <RatingItem key={i} index={i} />)}
      </Row>
    </RatingContext.Provider>
  );
}

export function RatingItem({
  index = 0,
  className,
  style,
  children,
}: {
  readonly index?: number;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode | ((state: RatingItemRenderProps) => React.ReactNode);
}): React.ReactElement {
  const ctx = React.useContext(RatingContext);
  const rtl = useRtl();
  const displayVal = ctx?.hovered ?? ctx?.value ?? 0;
  const starNum = index + 1;
  const isActive = displayVal >= starNum;
  const diff = displayVal - index;
  const isPartial = !isActive && diff > 0 && diff < 1;
  const partialPercent = isPartial ? Math.round(diff * 100) : isActive ? 100 : 0;
  const dim = ctx?.size === 'lg' ? 24 : ctx?.size === 'sm' ? 16 : 20;

  const state: RatingItemRenderProps = {
    index,
    isActive,
    isPartial,
    partialPercent,
    isDisabled: Boolean(ctx?.isDisabled),
  };

  const handleKeyDown = (ev: HostKeyEvent) => {
    if (!ctx || ctx.isDisabled || ctx.isReadOnly) return;
    const key = readingKey(ev.key, rtl);
    if (key === 'ArrowRight' || key === 'ArrowUp') {
      ev.preventDefault();
      ctx.select(Math.min(ctx.max, ctx.value + 1));
    } else if (key === 'ArrowLeft' || key === 'ArrowDown') {
      ev.preventDefault();
      ctx.select(Math.max(1, ctx.value - 1));
    }
  };

  const customIcon =
    typeof children === 'function'
      ? children(state)
      : (children ?? (typeof ctx?.icon === 'function' ? ctx.icon(state) : ctx?.icon));

  return (
    <Pressable
      role="radio"
      ariaChecked={Math.round(ctx?.value ?? 0) === starNum}
      ariaLabel={`${starNum} star${starNum === 1 ? '' : 's'}`}
      disabled={ctx?.isDisabled}
      className={className}
      dataKind="rating-item"
      onPointerEnter={() => {
        if (!ctx?.isDisabled && !ctx?.isReadOnly) ctx?.setHovered(starNum);
      }}
      onActivate={() => ctx?.select(starNum)}
      onKeyDown={handleKeyDown}
      style={composeStyles(
        {
          layout: {
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: insets(2),
          },
          material: new SolidMaterial(transparentColor),
          border: { width: 0, style: 'none', color: transparentColor },
          typography: {
            color: isActive || isPartial ? colorToken('warning') : colorToken('border'),
          },
          cursor: ctx?.isDisabled || ctx?.isReadOnly ? 'default' : 'pointer',
        },
        style,
      )}
    >
      {customIcon ?? <KgxIcon name="star" size={dim} strokeWidth={1.65} />}
    </Pressable>
  );
}

export const Rating = Object.assign(RatingRoot, {
  Item: RatingItem,
});
