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
import { useKgxUi } from '../../../context.js';
import { Box, Row, Stack, Text } from '../../../elements.js';
import { CalendarDate } from '../../../date/model.js';
import { AGENDA_TIME_COLUMN_WIDTH } from './styles.js';
import {
  formatHourCycleOption,
  isSameCalendarDay,
  isWeekendDate,
  minutesToDateTime,
} from './date.js';
import { atStart } from './direction.js';
import { useWindowSlideSpring } from './drag.js';
import { AgendaDaysTrack } from './track.js';
import { useAgendaContext, useAgendaNow } from './types.js';

const INITIAL_BODY_LAYER = { y: 0, opacity: 1 } as const;

export function AgendaBody({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const ag = useAgendaContext();
  const { viewport } = useKgxUi();
  const viewKey = ag?.view ?? 'week';
  const viewMotionRef = useWindowSlideSpring(viewKey, 1, viewport.reducedMotion, {
    axis: 'y',
    distancePx: 6,
    fromOpacity: 0.45,
  });

  return (
    <Stack
      gapPx={0}
      className={className}
      dataAttrs={{ slot: 'agenda-body' }}
      style={composeStyles(
        {
          layout: {
            flexGrow: 1,
            minHeight: px(0),
            width: pct(100),
            position: 'relative',
            overflow: 'hidden',
          },
        },
        style,
      )}
    >
      <Box
        motionLayerRef={viewMotionRef}
        motionLayer={INITIAL_BODY_LAYER}
        style={{
          layout: {
            width: pct(100),
            flexGrow: 1,
            minHeight: px(0),
            display: 'flex',
            direction: 'column',
          },
        }}
      >
        {children}
      </Box>
    </Stack>
  );
}

export function AgendaDayHeader({
  date,
  className,
  style,
}: {
  readonly date: CalendarDate;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const ag = useAgendaContext();
  const now = useAgendaNow();
  const timeZone = ag?.timeZone ?? 'UTC';
  const isToday = Boolean(now && isSameCalendarDay(date, now.today));
  const isWeekend = isWeekendDate(date);
  const compact = ag?.isCompact ?? false;

  const weekday = React.useMemo(() => {
    try {
      return new Intl.DateTimeFormat(ag?.locale, { weekday: 'short', timeZone }).format(
        date.toDate(timeZone),
      );
    } catch {
      return '';
    }
  }, [ag?.locale, date, timeZone]);

  const totalCols = Math.max(1, ag?.renderedDays.length ?? 1);

  return (
    <Row
      justify="center"
      align="center"
      gapPx={6}
      className={className}
      dataAttrs={{
        slot: 'agenda-day-header',
        today: isToday || undefined,
        weekend: isWeekend || undefined,
      }}
      style={composeStyles(
        {
          layout: {
            width: pct(100 / totalCols),
            flexShrink: 0,
            height: px(40),
            padding: insets(6, 0),
          },
        },
        style,
      )}
    >
      <Text
        size={compact ? 10 : 12}
        weight={500}
        tone={isToday ? 'primary' : 'muted'}
        dataAttrs={{ slot: 'agenda-day-header-name', today: isToday || undefined }}
        style={{ typography: { lineHeight: 1 } }}
      >
        {weekday}
      </Text>
      <Box
        dataAttrs={{ slot: 'agenda-day-header-date', today: isToday || undefined }}
        style={{
          layout: {
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: insets(2, 5),
          },
          ...(isToday ? { material: new SolidMaterial(colorToken('critical')) } : {}),
          corners: corners(8),
        }}
      >
        <Text
          size={12}
          weight={500}
          style={{
            typography: {
              lineHeight: 1,
              color: isToday ? colorToken('criticalForeground') : colorToken('textMuted'),
              tabularNums: true,
            },
          }}
        >
          {date.day}
        </Text>
      </Box>
    </Row>
  );
}

export function AgendaWeekHeader({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const ag = useAgendaContext();
  const renderedDays = ag?.renderedDays ?? [];
  return (
    <Row
      align="center"
      gapPx={0}
      className={className}
      dataAttrs={{ slot: 'agenda-week-header' }}
      style={composeStyles(
        {
          layout: {
            width: pct(100),
            flexShrink: 0,
            padding: insets(0, 0, 0, AGENDA_TIME_COLUMN_WIDTH),
          },
          border: {
            width: 0,
            style: 'solid',
            color: transparentColor,
            sides: { bottom: { width: 1, color: colorToken('separator') } },
          },
        },
        style,
      )}
    >
      <AgendaDaysTrack dataSlot="agenda-week-header-days">
        {children ?? renderedDays.map((d) => <AgendaDayHeader key={d.toString()} date={d} />)}
      </AgendaDaysTrack>
    </Row>
  );
}

export function AgendaCurrentTimeIndicator({
  className,
  style,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement | null {
  const ag = useAgendaContext();
  const rtl = useRtl();
  const now = useAgendaNow();
  const startHour = ag?.startHour ?? 0;
  const endHour = ag?.endHour ?? 24;
  const slotDuration = ag?.slotDuration ?? 60;
  const slotHeight = ag?.slotHeight ?? 60;
  const timeZone = ag?.timeZone ?? 'UTC';
  const renderedDays = ag?.renderedDays ?? [];
  const visibleDays = ag?.visibleDays ?? [];
  const compact = ag?.isCompact ?? false;

  const fmt = React.useMemo(
    () =>
      new Intl.DateTimeFormat(ag?.locale, {
        hour: 'numeric',
        minute: '2-digit',
        timeZone,
        ...formatHourCycleOption(ag?.hourCycle),
      }),
    [ag?.hourCycle, ag?.locale, timeZone],
  );

  if (!now || now.minutes < startHour * 60 || now.minutes > endHour * 60) return null;

  const todayIdx = renderedDays.findIndex((d) => isSameCalendarDay(d, now.today));
  if (todayIdx < 0) return null;

  const slotsElapsed = (now.minutes - startHour * 60) / slotDuration;
  const topPx = slotsElapsed * slotHeight;
  const label = fmt.format(minutesToDateTime(now).toDate(timeZone));
  const isTodayVisible = visibleDays.some((d) => isSameCalendarDay(d, now.today));
  const totalRendered = Math.max(1, renderedDays.length);

  return (
    <Row
      align="center"
      gapPx={0}
      className={className}
      dataAttrs={{ slot: 'agenda-current-time-indicator' }}
      style={composeStyles(
        {
          layout: {
            position: 'absolute',
            inset: { top: px(topPx), left: px(0), right: px(0) },
            width: pct(100),
            height: px(0),
            zIndex: 30,
          },
          pointerEvents: 'none',
        },
        style,
      )}
    >
      <Row
        justify="end"
        align="center"
        gapPx={0}
        style={{
          layout: {
            width: px(AGENDA_TIME_COLUMN_WIDTH),
            flexShrink: 0,
            padding: insets(0, 4, 0, 0),
          },
        }}
      >
        <Box
          dataAttrs={{ slot: 'agenda-current-time-label' }}
          style={{
            layout: { padding: insets(2, 5) },
            material: new SolidMaterial(colorToken('critical')),
            corners: corners(6),
          }}
        >
          <Text
            size={compact ? 9 : 10}
            weight={600}
            style={{
              typography: {
                lineHeight: 1,
                color: colorToken('criticalForeground'),
                whiteSpace: 'nowrap',
                tabularNums: true,
              },
            }}
          >
            {label}
          </Text>
        </Box>
      </Row>

      <Box
        dataAttrs={{ slot: 'agenda-current-time-line' }}
        style={{
          layout: { flexGrow: 1, height: px(8), position: 'relative', minWidth: px(0) },
        }}
      >
        {isTodayVisible ? (
          <Box
            style={{
              layout: {
                position: 'absolute',
                inset: { top: px(3), right: px(0), left: px(0) },
                width: pct(100),
                height: px(2),
              },
              material: new SolidMaterial(colorToken('critical')),
              opacity: 0.25,
            }}
          />
        ) : null}
        <Box
          style={{
            layout: {
              position: 'absolute',
              inset: { top: px(0), right: px(0), bottom: px(0), left: px(0) },
            },
          }}
        >
          <AgendaDaysTrack dataSlot="agenda-current-time-days">
            <Row gapPx={0} align="stretch" style={{ layout: { width: pct(100), height: px(8) } }}>
              {renderedDays.map((day, idx) => (
                <Box
                  key={day.toString()}
                  style={{
                    layout: {
                      width: pct(100 / totalRendered),
                      flexShrink: 0,
                      height: px(8),
                      position: 'relative',
                    },
                  }}
                >
                  {idx === todayIdx ? (
                    <>
                      <Box
                        style={{
                          layout: {
                            position: 'absolute',
                            inset: { top: px(3), left: px(0), right: px(0) },
                            height: px(2),
                          },
                          material: new SolidMaterial(colorToken('critical')),
                        }}
                      />
                      <Box
                        style={{
                          layout: {
                            position: 'absolute',
                            inset: { ...atStart(rtl, px(-3.5)), top: px(0) },
                            width: px(8),
                            height: px(8),
                          },
                          material: new SolidMaterial(colorToken('critical')),
                          corners: corners(999),
                        }}
                      />
                    </>
                  ) : null}
                </Box>
              ))}
            </Row>
          </AgendaDaysTrack>
        </Box>
      </Box>
    </Row>
  );
}
