/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  pct,
  px,
  SolidMaterial,
  transparentColor,
  type UiStyleSpec,
} from '@kgx/ir';
import type { HostKeyEvent } from '@kgx/host';
import { inputContract } from '@kgx/contracts';
import { useSkin } from '../../design/skin.js';
import { composeStyles } from '../../styles/sheet.js';
import { CONTROL_SIZES, type ControlSize } from '../../tokens/controls.js';
import { useKgxUi } from '../context.js';
import { Box, Pressable, Row, Text } from '../elements.js';
import type { CalendarDateTime } from './model.js';

export type DateSegmentType =
  'year' | 'month' | 'day' | 'hour' | 'minute' | 'second' | 'dayPeriod' | 'literal';

export interface DateSegmentData {
  readonly type: DateSegmentType;
  readonly text: string;
  readonly value?: number;
  readonly isPlaceholder: boolean;
  readonly isEditable: boolean;
}

export interface DateFieldCtx {
  readonly id: string;
  readonly value: CalendarDateTime | null;
  readonly segments: readonly DateSegmentData[];
  readonly activeIndex: number;
  readonly focused: boolean;
  readonly isDisabled: boolean;
  readonly isReadOnly: boolean;
  readonly isInvalid: boolean;
  readonly fullWidth: boolean;
  readonly variant: 'primary' | 'secondary';
  readonly size: ControlSize;
  readonly setFocused: (focused: boolean) => void;
  readonly setActiveIndex: (index: number) => void;
  readonly adjustSegment: (type: DateSegmentType, delta: number) => void;
  readonly typeSegmentDigit: (type: DateSegmentType, digit: number) => void;
  readonly clearSegment: (type: DateSegmentType) => void;
}

export const DateFieldContext = React.createContext<DateFieldCtx | null>(null);

export function DateFieldGroup({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const { theme } = useKgxUi();
  const df = React.useContext(DateFieldContext);
  const skin = useSkin(inputContract.name, { size: df?.size ?? 'md' });
  const dim = CONTROL_SIZES[df?.size ?? 'md'];
  return (
    <Row
      role="group"
      gapPx={6}
      align="center"
      className={className}
      dataKind="date-field-group"
      style={composeStyles(
        skin.style(
          'field',
          {
            layout: {
              display: 'inline-flex',
              direction: 'row',
              alignItems: 'center',
              minHeight: px(dim.height),
              padding: insets(0, 10),
              ...(df?.fullWidth ? { width: pct(100) } : {}),
            },
            material: new SolidMaterial(
              colorToken(df?.variant === 'secondary' ? 'surfaceSecondary' : 'card'),
            ),
            corners: corners(theme.palette.radii.field),
            border: {
              width: df?.focused ? 1.5 : 1,
              style: 'solid',
              color: df?.isInvalid
                ? colorToken('critical')
                : df?.focused
                  ? colorToken('focusRing')
                  : colorToken('border'),
            },
            opacity: df?.isDisabled ? 0.5 : 1,
          },
          ['field', 'card'],
        ),
        style,
      )}
    >
      {children}
    </Row>
  );
}

export function DateFieldInputContainer({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Row
      gapPx={2}
      align="center"
      className={className}
      style={composeStyles({ layout: { flexGrow: 1 } }, style)}
    >
      {children}
    </Row>
  );
}

export function DateFieldInput({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: (segment: DateSegmentData) => React.ReactNode;
}): React.ReactElement {
  const df = React.useContext(DateFieldContext);
  const segments = df?.segments ?? [];
  // A format that runs from right to left says so with a mark (U+200F) between its parts.
  const mirrored = segments.some(({ text }) => text.includes('\u200f'));
  return (
    <Row
      gapPx={1}
      align="center"
      className={className}
      dataKind="date-field-input"
      style={composeStyles(
        { layout: { flexGrow: 1, ...(mirrored ? {} : { writingDirection: 'ltr' as const }) } },
        style,
      )}
    >
      {segments.map((segment, index) =>
        children ? (
          <React.Fragment key={`${segment.type}-${index}`}>{children(segment)}</React.Fragment>
        ) : (
          <DateFieldSegment key={`${segment.type}-${index}`} segment={segment} index={index} />
        ),
      )}
    </Row>
  );
}

export function DateFieldSegment({
  segment,
  index = 0,
  className,
  style,
}: {
  readonly segment: DateSegmentData;
  readonly index?: number;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const df = React.useContext(DateFieldContext);
  if (!segment.isEditable) {
    return (
      <Text
        size={13.5}
        tone="muted"
        className={className}
        // A space between two parts is a part of the format, and a page would drop it.
        style={composeStyles({ typography: { whiteSpace: 'pre' } }, style)}
      >
        {segment.text}
      </Text>
    );
  }
  const active = Boolean(df?.focused && df.activeIndex === index);
  const moveEditable = (dir: 1 | -1) => {
    if (!df) return;
    for (let next = index + dir; next >= 0 && next < df.segments.length; next += dir) {
      if (df.segments[next]?.isEditable) {
        df.setActiveIndex(next);
        return;
      }
    }
  };
  const handleKeyDown = (event: HostKeyEvent) => {
    if (!df || df.isDisabled || df.isReadOnly) return;
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      df.adjustSegment(segment.type, 1);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      df.adjustSegment(segment.type, -1);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      moveEditable(1);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      moveEditable(-1);
    } else if (event.key === 'Backspace' || event.key === 'Delete') {
      event.preventDefault();
      df.clearSegment(segment.type);
    } else if (/^[0-9]$/.test(event.key)) {
      event.preventDefault();
      df.typeSegmentDigit(segment.type, Number(event.key));
    } else if (
      segment.type === 'dayPeriod' &&
      (event.key.toLowerCase() === 'a' || event.key.toLowerCase() === 'p')
    ) {
      event.preventDefault();
      df.adjustSegment('dayPeriod', 1);
    }
  };
  return (
    <Pressable
      role="spinbutton"
      ariaLabel={segment.type}
      tabIndex={df?.isDisabled ? -1 : 0}
      disabled={df?.isDisabled}
      className={className}
      dataKind="date-field-segment"
      onFocus={() => {
        df?.setFocused(true);
        df?.setActiveIndex(index);
      }}
      onBlur={() => df?.setFocused(false)}
      onActivate={() => {
        df?.setFocused(true);
        df?.setActiveIndex(index);
      }}
      onKeyDown={handleKeyDown}
      style={composeStyles(
        {
          layout: { padding: insets(2, 3) },
          material: new SolidMaterial(active ? colorToken('accent') : transparentColor),
          corners: corners(4),
          border: { width: 0, style: 'none', color: transparentColor },
          cursor: df?.isDisabled ? 'default' : 'text',
        },
        style,
      )}
    >
      <Text
        mono
        size={13.5}
        style={{
          typography: {
            color: active
              ? colorToken('accentForeground')
              : segment.isPlaceholder
                ? colorToken('placeholder')
                : colorToken('textPrimary'),
            tabularNums: true,
          },
        }}
      >
        {segment.text}
      </Text>
    </Pressable>
  );
}

export function DateFieldPrefix({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Box
      className={className}
      style={composeStyles(
        { layout: { flexShrink: 0 }, typography: { color: colorToken('textMuted') } },
        style,
      )}
    >
      {children}
    </Box>
  );
}

export function DateFieldSuffix({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Box
      className={className}
      style={composeStyles(
        { layout: { flexShrink: 0 }, typography: { color: colorToken('textMuted') } },
        style,
      )}
    >
      {children}
    </Box>
  );
}
