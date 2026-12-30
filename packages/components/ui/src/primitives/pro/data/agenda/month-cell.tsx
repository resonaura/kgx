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
import { useRtl } from '../../../../adaptive/direction.js';
import { composeStyles } from '../../../../styles/sheet.js';
import { Box, Pressable, Text } from '../../../elements.js';
import { CalendarDate } from '../../../date/model.js';
import { isSameCalendarDay, isSameCalendarMonth, isWeekendDate } from './date.js';
import { atStart } from './direction.js';
import { useFocusRegistry } from './drag.js';
import { resolveEventAccent, weekendBackground } from './styles.js';
import { useAgendaContext, useAgendaNow, useAgendaStaticOverlay } from './types.js';

/** The hour of an event that is made on a day without one. */
const MORNING = 9;

export function AgendaMonthCell({
  date,
  maxEvents = 2,
  moreLabel,
  spanningRowCount = 0,
  className,
  style,
  children,
}: {
  readonly date: CalendarDate;
  readonly maxEvents?: number;
  readonly moreLabel?: (count: number) => string;
  readonly spanningRowCount?: number;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const ag = useAgendaContext();
  const rtl = useRtl();
  const now = useAgendaNow();
  const overlay = useAgendaStaticOverlay();
  const isOverlay = overlay !== null;
  const timeZone = ag?.timeZone ?? 'UTC';
  const compact = ag?.isCompact ?? false;
  const isToday = Boolean(now && isSameCalendarDay(date, now.today));
  const refDate = overlay?.referenceDate ?? ag?.date;
  const isOutsideMonth = refDate ? !isSameCalendarMonth(date, refDate) : false;
  const isWeekend = isWeekendDate(date);
  const isFirstCol = ag
    ? ag.visibleWeeks.some((w) => w[0] && isSameCalendarDay(w[0], date))
    : false;
  const isDropTarget = !isOverlay && ag?.dropPreview?.dateStr === date.toString();
  const isDraggingMonth = !isOverlay && ag?.dragState.type === 'moving-month';
  const moreRef = useFocusRegistry(
    date.toString(),
    isOverlay ? undefined : ag?.registerCellMoreFocus,
  );

  React.useEffect(() => {
    if (isOverlay) return undefined;
    return () => ag?.registerMonthCellBounds?.(date.toString(), null);
  }, [ag, date, isOverlay]);

  const dateLabel = React.useMemo(() => {
    if (date.day !== 1) return String(date.day);
    try {
      const m = new Intl.DateTimeFormat(ag?.locale, { month: 'short', timeZone }).format(
        date.toDate(timeZone),
      );
      return `${m} ${date.day}`;
    } catch {
      return `${date.month}/${date.day}`;
    }
  }, [ag?.locale, date, timeZone]);

  const childArray = React.Children.toArray(children);
  const hasOverflow = childArray.length > maxEvents;
  const visibleChildren = hasOverflow ? childArray.slice(0, maxEvents) : childArray;
  const overflowCount = childArray.length - maxEvents;

  const eventHeight = compact ? 16 : 20;
  const eventGap = compact ? 1 : 2;
  const dateOffset = compact ? 18 : 22;
  const spanningZone =
    spanningRowCount > 0
      ? spanningRowCount * eventHeight + (spanningRowCount - 1) * eventGap + eventGap
      : 0;

  const openDayView = () => {
    ag?.setDate(date);
    ag?.setView('day');
  };

  const lastPressAtRef = React.useRef(0);
  const handleCellPress = () => {
    const t = Date.now();
    if (t - lastPressAtRef.current <= 350) {
      lastPressAtRef.current = 0;
      if (ag?.createOn === 'double-press' && ag.onEventCreate) ag.createEventAt(date, MORNING);
      else openDayView();
      return;
    }
    lastPressAtRef.current = t;
    if (ag?.createOn === 'double-press') ag.selectEvent(null);
  };

  const formatMore = moreLabel ?? ag?.labels.more ?? ((n: number) => `${n} more`);

  return (
    <Box
      onBoundsChange={
        !isOverlay && isDraggingMonth
          ? (bounds) => ag?.registerMonthCellBounds?.(date.toString(), bounds)
          : undefined
      }
      className={className}
      dataAttrs={{
        slot: 'agenda-month-cell',
        date: date.toString(),
        today: isToday || undefined,
        'outside-month': isOutsideMonth || undefined,
        weekend: isWeekend || undefined,
        'drop-target': isDropTarget || undefined,
      }}
      onPress={handleCellPress}
      style={composeStyles(
        {
          layout: {
            width: pct(100 / 7),
            flexShrink: 0,
            padding: insets(spanningZone + dateOffset, 4, 4, 4),
            display: 'flex',
            direction: 'column',
            gap: px(2),
            position: 'relative',
            overflow: isDraggingMonth ? 'visible' : 'hidden',
          },
          ...(isWeekend ? { material: weekendBackground() } : {}),
          ...(isFirstCol
            ? {}
            : {
                border: {
                  width: 0,
                  style: 'solid',
                  color: transparentColor,
                  sides: atStart(rtl, { width: 1, color: colorToken('separator') }),
                },
              }),
          ...(isDropTarget
            ? {
                shadows: [
                  {
                    offsetX: 0,
                    offsetY: 0,
                    blurRadius: 0,
                    spreadRadius: 2,
                    color: resolveEventAccent(ag?.dropPreview?.color),
                    inset: true,
                  },
                ],
                corners: corners(6),
              }
            : {}),
          opacity: isOutsideMonth ? 0.4 : 1,
        },
        style,
      )}
    >
      <Pressable
        stopPropagation
        onActivate={openDayView}
        dataAttrs={{ slot: 'agenda-month-cell-date', today: isToday || undefined }}
        style={{
          layout: {
            position: 'absolute',
            inset: { right: px(4), top: px(4) },
            zIndex: 10,
            padding: insets(2, 5),
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          },
          material: new SolidMaterial(isToday ? colorToken('critical') : transparentColor),
          corners: corners(8),
          cursor: 'pointer',
          states: {
            hover: {
              material: new SolidMaterial(
                isToday ? colorToken('critical') : colorToken('surfaceHover'),
              ),
            },
          },
        }}
      >
        <Text
          size={compact ? 9 : 11}
          weight={500}
          style={{
            typography: {
              lineHeight: 1,
              color: isToday ? colorToken('criticalForeground') : colorToken('textMuted'),
              tabularNums: true,
            },
          }}
        >
          {dateLabel}
        </Text>
      </Pressable>

      {visibleChildren}

      {hasOverflow ? (
        <Pressable
          pressableRef={moreRef}
          stopPropagation
          onActivate={openDayView}
          dataAttrs={{ slot: 'agenda-month-cell-more' }}
          style={{
            layout: {
              width: pct(100),
              minWidth: px(0),
              padding: insets(2, 6),
              display: 'flex',
              direction: 'row',
              alignItems: 'center',
              justifyContent: 'start',
            },
            material: new SolidMaterial(transparentColor),
            corners: corners(4),
            cursor: 'pointer',
            states: {
              hover: { material: new SolidMaterial(colorToken('surfaceHover')) },
            },
          }}
        >
          <Text
            size={10}
            tone="muted"
            style={{
              layout: { flexGrow: 1, minWidth: px(0) },
              typography: { truncate: true, lineHeight: 1.25 },
            }}
          >
            {formatMore(overflowCount)}
          </Text>
        </Pressable>
      ) : null}
    </Box>
  );
}
