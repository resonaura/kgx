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
import type { Time } from './model.js';

export type TimeSegmentType = 'hour' | 'minute' | 'second' | 'dayPeriod' | 'literal';

export interface TimeSegmentData {
  readonly type: TimeSegmentType;
  readonly text: string;
  readonly value?: number;
  readonly isPlaceholder: boolean;
  readonly isEditable: boolean;
}

export interface TimeFieldCtx {
  readonly id: string;
  readonly value: Time | null;
  readonly segments: readonly TimeSegmentData[];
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
  readonly adjustSegment: (type: TimeSegmentType, delta: number) => void;
  readonly typeSegmentDigit: (type: TimeSegmentType, digit: number) => void;
  readonly clearSegment: () => void;
}

export const TimeFieldContext = React.createContext<TimeFieldCtx | null>(null);

export function TimeFieldGroup({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const { theme } = useKgxUi();
  const tf = React.useContext(TimeFieldContext);
  const skin = useSkin(inputContract.name, { size: tf?.size ?? 'md' });
  const dim = CONTROL_SIZES[tf?.size ?? 'md'];
  return (
    <Row
      role="group"
      gapPx={6}
      align="center"
      className={className}
      dataKind="time-field-group"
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
              ...(tf?.fullWidth ? { width: pct(100) } : {}),
            },
            material: new SolidMaterial(
              colorToken(tf?.variant === 'secondary' ? 'surfaceSecondary' : 'card'),
            ),
            corners: corners(theme.palette.radii.field),
            border: {
              width: tf?.focused ? 1.5 : 1,
              style: 'solid',
              color: tf?.isInvalid
                ? colorToken('critical')
                : tf?.focused
                  ? colorToken('focusRing')
                  : colorToken('border'),
            },
            opacity: tf?.isDisabled ? 0.5 : 1,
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

export function TimeFieldInput({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: (segment: TimeSegmentData) => React.ReactNode;
}): React.ReactElement {
  const tf = React.useContext(TimeFieldContext);
  const segments = tf?.segments ?? [];
  return (
    <Row
      gapPx={1}
      align="center"
      className={className}
      dataKind="time-field-input"
      // Hours come before minutes in every script.
      style={composeStyles({ layout: { flexGrow: 1, writingDirection: 'ltr' } }, style)}
    >
      {segments.map((segment, index) =>
        children ? (
          <React.Fragment key={`${segment.type}-${index}`}>{children(segment)}</React.Fragment>
        ) : (
          <TimeFieldSegment key={`${segment.type}-${index}`} segment={segment} index={index} />
        ),
      )}
    </Row>
  );
}

export function TimeFieldSegment({
  segment,
  index = 0,
  className,
  style,
}: {
  readonly segment: TimeSegmentData;
  readonly index?: number;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const tf = React.useContext(TimeFieldContext);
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
  const active = Boolean(tf?.focused && tf.activeIndex === index);
  const moveEditable = (dir: 1 | -1) => {
    if (!tf) return;
    for (let next = index + dir; next >= 0 && next < tf.segments.length; next += dir) {
      if (tf.segments[next]?.isEditable) {
        tf.setActiveIndex(next);
        return;
      }
    }
  };
  const handleKeyDown = (event: HostKeyEvent) => {
    if (!tf || tf.isDisabled || tf.isReadOnly) return;
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      tf.adjustSegment(segment.type, 1);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      tf.adjustSegment(segment.type, -1);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      moveEditable(1);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      moveEditable(-1);
    } else if (event.key === 'Backspace' || event.key === 'Delete') {
      event.preventDefault();
      tf.clearSegment();
    } else if (/^[0-9]$/.test(event.key)) {
      event.preventDefault();
      tf.typeSegmentDigit(segment.type, Number(event.key));
    } else if (
      segment.type === 'dayPeriod' &&
      (event.key.toLowerCase() === 'a' || event.key.toLowerCase() === 'p')
    ) {
      event.preventDefault();
      tf.adjustSegment('dayPeriod', 1);
    }
  };
  return (
    <Pressable
      role="spinbutton"
      ariaLabel={segment.type}
      tabIndex={tf?.isDisabled ? -1 : 0}
      disabled={tf?.isDisabled}
      className={className}
      dataKind="time-field-segment"
      onFocus={() => {
        tf?.setFocused(true);
        tf?.setActiveIndex(index);
      }}
      onBlur={() => tf?.setFocused(false)}
      onActivate={() => {
        tf?.setFocused(true);
        tf?.setActiveIndex(index);
      }}
      onKeyDown={handleKeyDown}
      style={composeStyles(
        {
          layout: { padding: insets(2, 3) },
          material: new SolidMaterial(active ? colorToken('accent') : transparentColor),
          corners: corners(4),
          border: { width: 0, style: 'none', color: transparentColor },
          cursor: tf?.isDisabled ? 'default' : 'text',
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

export function TimeFieldPrefix({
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

export function TimeFieldSuffix({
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
