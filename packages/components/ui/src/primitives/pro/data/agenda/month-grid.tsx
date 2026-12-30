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
import { DEFAULT_SCROLL_SHADOW_SIZE_PX } from '@kgx/host';
import { useRtl } from '../../../../adaptive/direction.js';
import { composeStyles } from '../../../../styles/sheet.js';
import { useKgxUi } from '../../../context.js';
import { Box, Pressable, Row, Stack, Text } from '../../../elements.js';
import { ScrollView } from '../../../media.js';
import { isSameCalendarDay, minutesToDateTime, toCalendarDateTime } from './date.js';
import { atStart } from './direction.js';
import { useMonthDualPaneTransition } from './drag.js';
import { AgendaMonthCell } from './month-cell.js';
import { AgendaMonthEvent } from './month-event.js';
import { useSelectedBounds } from './selected.js';
import { resolvePillEventSurface } from './styles.js';
import type { CalendarDate } from '../../../date/model.js';
import {
  AgendaStaticOverlayContext,
  useAgendaContext,
  useAgendaNow,
  type AgendaEvent,
  type AgendaMonthRowLayout,
  type NormalizedAgendaEvent,
} from './types.js';

export { AgendaMonthCell };

const INITIAL_MONTH_SLIDE_LAYER = { x: 0, opacity: 1 } as const;
const INITIAL_MONTH_EXIT_LAYER = { x: 0, opacity: 1 } as const;
const EMPTY_ROW_LAYOUT: AgendaMonthRowLayout = { items: [], rowCount: 0, rowCountPerCol: [] };
const EMPTY_EVENTS: readonly NormalizedAgendaEvent[] = [];
const MonthGridWidthContext = React.createContext<number>(0);

interface MonthPaneRow {
  readonly week: readonly CalendarDate[];
  readonly rowLayout: AgendaMonthRowLayout;
  readonly cellEvents: readonly (readonly NormalizedAgendaEvent[])[];
}

interface MonthPaneSnapshot {
  readonly key: string;
  readonly referenceDate: CalendarDate | undefined;
  readonly rows: readonly MonthPaneRow[];
}

function renderMonthPaneRows(
  rows: readonly MonthPaneRow[],
  compact: boolean,
): React.ReactElement[] {
  return rows.map((entry, rowIdx) => (
    <AgendaMonthRow
      key={rowIdx}
      spanningRowCount={entry.rowLayout.rowCount}
      isLast={rowIdx === rows.length - 1}
    >
      {entry.rowLayout.items.map((item) => (
        <AgendaMonthSpanningEvent
          key={item.event.id}
          event={item.event}
          colStart={item.colStart}
          colSpan={item.colSpan}
          row={item.row}
        />
      ))}
      {entry.week.map((day, colIdx) => (
        <AgendaMonthCell
          key={colIdx}
          date={day}
          maxEvents={compact ? 1 : 2}
          spanningRowCount={entry.rowLayout.rowCount}
        >
          {(entry.cellEvents[colIdx] ?? EMPTY_EVENTS).map((ev) => (
            <AgendaMonthEvent key={ev.id} event={ev} />
          ))}
        </AgendaMonthCell>
      ))}
    </AgendaMonthRow>
  ));
}

export function AgendaMonthGrid({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const ag = useAgendaContext();
  const now = useAgendaNow();
  const { viewport } = useKgxUi();
  const timeZone = ag?.timeZone ?? 'UTC';
  const visibleWeeks = ag?.visibleWeeks ?? [];
  const compact = ag?.isCompact ?? false;

  const weekdayLabels = React.useMemo(() => {
    if (visibleWeeks.length === 0 || visibleWeeks[0]!.length === 0) return [];
    try {
      const fmt = new Intl.DateTimeFormat(ag?.locale, { weekday: 'short', timeZone });
      return visibleWeeks[0]!.map((d) => fmt.format(d.toDate(timeZone)));
    } catch {
      return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    }
  }, [ag?.locale, timeZone, visibleWeeks]);

  const todayColIdx = React.useMemo(() => {
    if (!now) return -1;
    for (const week of visibleWeeks) {
      const idx = week.findIndex((d) => isSameCalendarDay(d, now.today));
      if (idx >= 0) return idx;
    }
    return -1;
  }, [now, visibleWeeks]);

  const monthKey = ag ? `${ag.date.year}-${ag.date.month}` : 'month';
  const currentSnapshot = React.useMemo<MonthPaneSnapshot>(
    () => ({
      key: monthKey,
      referenceDate: ag?.date,
      rows: visibleWeeks.map((week) => ({
        week,
        rowLayout: ag?.getMonthRowLayout(week) ?? EMPTY_ROW_LAYOUT,
        cellEvents: week.map((day) => ag?.getPerCellEvents(day, week) ?? EMPTY_EVENTS),
      })),
    }),
    [ag, monthKey, visibleWeeks],
  );

  const { exiting, enterRef, exitRef, viewportWidthRef } = useMonthDualPaneTransition(
    currentSnapshot,
    ag?.navDirection ?? 0,
    viewport.reducedMotion,
  );
  const [gridWidth, setGridWidth] = React.useState(0);

  return (
    <MonthGridWidthContext.Provider value={gridWidth}>
      <Stack
        gapPx={0}
        className={className}
        dataAttrs={{ slot: 'agenda-month-grid' }}
        style={composeStyles({ layout: { width: pct(100), flexGrow: 1, minHeight: px(0) } }, style)}
      >
        {weekdayLabels.length > 0 ? (
          <Row
            align="center"
            gapPx={0}
            dataAttrs={{ slot: 'agenda-month-weekday-header' }}
            style={{
              layout: {
                width: pct(100),
                flexShrink: 0,
                zIndex: 20,
              },
              material: new SolidMaterial(colorToken('card')),
              border: {
                width: 0,
                style: 'solid',
                color: transparentColor,
                sides: { bottom: { width: 1, color: colorToken('separator') } },
              },
            }}
          >
            {weekdayLabels.map((label, idx) => {
              const isTodayCol = idx === todayColIdx;
              return (
                <Box
                  key={idx}
                  dataAttrs={{ slot: 'agenda-month-weekday', today: isTodayCol || undefined }}
                  style={{
                    layout: {
                      width: pct(100 / 7),
                      flexShrink: 0,
                      padding: insets(6, 0),
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    },
                  }}
                >
                  <Text
                    size={11}
                    weight={isTodayCol ? 600 : 500}
                    tone={isTodayCol ? 'primary' : 'muted'}
                  >
                    {label}
                  </Text>
                </Box>
              );
            })}
          </Row>
        ) : null}

        <ScrollView
          orientation="vertical"
          shadowSizePx={DEFAULT_SCROLL_SHADOW_SIZE_PX}
          edges={['top', 'bottom']}
          style={{
            layout: {
              flexGrow: 1,
              minHeight: px(0),
              width: pct(100),
            },
          }}
        >
          <Box
            onLayout={(size) => {
              viewportWidthRef.current = size.width;
              setGridWidth((prev) => (Math.abs(prev - size.width) < 0.5 ? prev : size.width));
            }}
            style={{
              layout: {
                width: pct(100),
                minHeight: pct(100),
                position: 'relative',
                overflowX: 'hidden',
                display: 'flex',
                direction: 'column',
              },
            }}
          >
            <Box
              motionLayerRef={enterRef}
              motionLayer={INITIAL_MONTH_SLIDE_LAYER}
              style={{
                layout: {
                  width: pct(100),
                  minHeight: pct(100),
                  flexGrow: 1,
                  display: 'flex',
                  direction: 'column',
                },
              }}
            >
              {children ?? renderMonthPaneRows(currentSnapshot.rows, compact)}
            </Box>
            {exiting && exiting.snapshot.referenceDate ? (
              <AgendaStaticOverlayContext.Provider
                value={{ referenceDate: exiting.snapshot.referenceDate }}
              >
                <Box
                  motionLayerRef={exitRef}
                  motionLayer={INITIAL_MONTH_EXIT_LAYER}
                  style={{
                    layout: {
                      position: 'absolute',
                      inset: { top: px(0), left: px(0), right: px(0) },
                      width: pct(100),
                      minHeight: pct(100),
                      display: 'flex',
                      direction: 'column',
                      zIndex: 10,
                    },
                    pointerEvents: 'none',
                  }}
                >
                  {renderMonthPaneRows(exiting.snapshot.rows, compact)}
                </Box>
              </AgendaStaticOverlayContext.Provider>
            ) : null}
          </Box>
        </ScrollView>
      </Stack>
    </MonthGridWidthContext.Provider>
  );
}

export function AgendaMonthRow({
  spanningRowCount = 0,
  isLast = false,
  className,
  style,
  children,
}: {
  readonly spanningRowCount?: number;
  readonly isLast?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const ag = useAgendaContext();
  const compact = ag?.isCompact ?? false;
  const isDraggingMonth = ag?.dragState.type === 'moving-month';
  void spanningRowCount;

  return (
    <Row
      align="stretch"
      gapPx={0}
      className={className}
      dataAttrs={{ slot: 'agenda-month-row' }}
      style={composeStyles(
        {
          layout: {
            width: pct(100),
            flexGrow: 1,
            minHeight: px(compact ? 72 : 100),
            position: 'relative',
            zIndex: isDraggingMonth ? 40 : 1,
          },
          ...(isLast
            ? {}
            : {
                border: {
                  width: 0,
                  style: 'solid',
                  color: transparentColor,
                  sides: { bottom: { width: 1, color: colorToken('separator') } },
                },
              }),
        },
        style,
      )}
    >
      {children}
    </Row>
  );
}

export function AgendaMonthSpanningEvent({
  event: rawEvent,
  colStart = 0,
  colSpan = 1,
  row = 0,
  className,
  style,
  children,
}: {
  readonly event: NormalizedAgendaEvent | AgendaEvent;
  readonly colStart?: number;
  readonly colSpan?: number;
  readonly row?: number;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const ag = useAgendaContext();
  const rtl = useRtl();
  const now = useAgendaNow();
  const compact = ag?.isCompact ?? false;
  const timeZone = ag?.timeZone ?? 'UTC';
  const endDt = toCalendarDateTime(rawEvent.end, timeZone);
  const status = rawEvent.status ?? 'confirmed';
  const isPast = Boolean(now && endDt.compare(minutesToDateTime(now)) <= 0);
  const isSelected = ag?.selectedEventId === rawEvent.id;
  const selectedBounds = useSelectedBounds(isSelected);

  const eventHeight = compact ? 16 : 20;
  const eventGap = compact ? 1 : 2;
  const dateOffset = compact ? 18 : 22;
  const topPx = dateOffset + row * (eventHeight + eventGap);

  const pill = resolvePillEventSurface({
    kind: 'monthSpanning',
    color: rawEvent.color,
    status,
    isPast,
    isSelected,
  });

  const handleKeyDown = (ev: HostKeyEvent) => {
    if (ev.target !== ev.currentTarget) return;
    if ((ev.key === 'Enter' || ev.key === ' ') && !ev.altKey && !ev.ctrlKey && !ev.metaKey) {
      ev.preventDefault();
      ag?.selectEvent(rawEvent.id);
    }
  };

  const gridWidth = React.useContext(MonthGridWidthContext);
  const startLength = gridWidth > 0 ? px((colStart / 7) * gridWidth) : pct((colStart / 7) * 100);
  const widthLength = gridWidth > 0 ? px((colSpan / 7) * gridWidth) : pct((colSpan / 7) * 100);

  return (
    <Box
      onBoundsChange={selectedBounds}
      style={{
        layout: {
          position: 'absolute',
          inset: { ...atStart(rtl, startLength), top: px(topPx) },
          width: widthLength,
          padding: insets(0, 4),
          zIndex: 5,
        },
      }}
    >
      <Pressable
        role="button"
        tabIndex={0}
        ariaSelected={isSelected}
        stopPropagation
        className={className}
        dataKind="agenda-month-spanning-event"
        dataAttrs={{
          slot: 'agenda-month-spanning-event',
          'event-id': rawEvent.id,
          status,
          selected: isSelected || undefined,
          past: isPast || undefined,
        }}
        onActivate={() => ag?.selectEvent(rawEvent.id)}
        onPointerEnter={() => ag?.onEventHover?.(rawEvent.id)}
        onPointerLeave={() => ag?.onEventHover?.(null)}
        onKeyDown={handleKeyDown}
        style={composeStyles(
          {
            ...pill.style,
            layout: {
              width: pct(100),
              height: px(eventHeight),
              padding: insets(0, 6),
              display: 'flex',
              direction: 'row',
              alignItems: 'center',
              overflow: 'hidden',
            },
            corners: corners(5),
            cursor: 'pointer',
          },
          style,
        )}
      >
        <Text
          size={compact ? 9 : 10}
          weight={500}
          style={{ typography: { color: pill.textColor, lineHeight: 1, truncate: true } }}
        >
          {children ?? rawEvent.title}
        </Text>
      </Pressable>
    </Box>
  );
}
