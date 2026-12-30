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
import { useRtl } from '../../../../adaptive/direction.js';
import { composeStyles } from '../../../../styles/sheet.js';
import { Box, Pressable, Row, Text } from '../../../elements.js';
import { KgxIcon } from '../../../icons/lucide.js';
import { isWeekendDate, minutesToDateTime, toCalendarDateTime } from './date.js';
import { atEnd, atStart } from './direction.js';
import { AGENDA_TIME_COLUMN_WIDTH, resolvePillEventSurface, weekendBackground } from './styles.js';
import { useSelectedBounds } from './selected.js';
import { AgendaDaysTrack } from './track.js';
import {
  useAgendaContext,
  useAgendaNow,
  type AgendaEvent,
  type NormalizedAgendaEvent,
} from './types.js';

const ALL_DAY_ROW_HEIGHT = 24;
const ALL_DAY_BAR_HEIGHT = 22;

export function AgendaAllDayLabel({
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
      size={11}
      tone="muted"
      className={className}
      dataAttrs={{ slot: 'agenda-all-day-label' }}
      style={composeStyles({ typography: { whiteSpace: 'nowrap', align: 'right' } }, style)}
    >
      {children}
    </Text>
  );
}

export function AgendaAllDayEvent({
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
  const normalized = ag?.events.find((item) => item.id === rawEvent.id);
  const end = normalized?.end ?? toCalendarDateTime(rawEvent.end, ag?.timeZone ?? 'UTC');
  const status = normalized?.status ?? rawEvent.status ?? 'confirmed';
  const color = normalized?.color ?? rawEvent.color;

  const isPast = Boolean(now && end && end.compare(minutesToDateTime(now)) <= 0);
  const isSelected = ag?.selectedEventId === rawEvent.id;
  const totalCols = Math.max(1, ag?.renderedDays.length ?? 1);
  const buffer = ag?.swipeBuffer ?? 0;
  const visibleCount = ag?.visibleDays.length ?? totalCols;
  const isVisible = colStart + colSpan > buffer && colStart < buffer + visibleCount;
  const selectedBounds = useSelectedBounds(isSelected && isVisible);
  const dayWidthPx =
    ag && ag.daysViewportWidth > 0 && visibleCount > 0 ? ag.daysViewportWidth / visibleCount : 0;
  const startLength =
    dayWidthPx > 0 ? px(colStart * dayWidthPx) : pct((colStart / totalCols) * 100);
  const widthLength = dayWidthPx > 0 ? px(colSpan * dayWidthPx) : pct((colSpan / totalCols) * 100);

  const pill = resolvePillEventSurface({
    kind: 'allDay',
    color,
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

  return (
    <Box
      ariaHidden={!isVisible || undefined}
      inert={!isVisible || undefined}
      onBoundsChange={selectedBounds}
      style={{
        layout: {
          position: 'absolute',
          inset: {
            ...atStart(rtl, startLength),
            top: px(row * ALL_DAY_ROW_HEIGHT + 4),
          },
          width: widthLength,
          padding: insets(0, 2),
          zIndex: 1,
        },
      }}
    >
      <Pressable
        role="button"
        tabIndex={isVisible ? 0 : -1}
        ariaSelected={isSelected}
        className={className}
        dataKind="agenda-all-day-event"
        dataAttrs={{
          slot: 'agenda-all-day-event',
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
              minHeight: px(ALL_DAY_BAR_HEIGHT),
              padding: insets(2, 8),
              display: 'flex',
              direction: 'row',
              alignItems: 'center',
              overflow: 'hidden',
            },
            corners: corners(6),
            cursor: 'pointer',
          },
          style,
        )}
      >
        <Text
          size={11.5}
          weight={500}
          style={{
            typography: {
              color: pill.textColor,
              truncate: true,
            },
          }}
        >
          {children ?? rawEvent.title}
        </Text>
      </Pressable>
    </Box>
  );
}

export function AgendaAllDaySection({
  expandLabel,
  collapseLabel,
  collapsedLabel,
  className,
  style,
  children,
}: {
  readonly expandLabel?: string;
  readonly collapseLabel?: string;
  readonly collapsedLabel?: (count: number) => string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const ag = useAgendaContext();
  const rtl = useRtl();
  const isExpanded = ag?.isAllDayExpanded ?? true;
  const renderedDays = ag?.renderedDays ?? [];
  const counts = ag?.allDayCountPerDay ?? [];
  const layoutItems = ag?.allDayLayout ?? [];
  const compact = ag?.isCompact ?? false;

  const labelNodes: React.ReactNode[] = [];
  const eventNodes: React.ReactNode[] = [];
  React.Children.forEach(children, (child) => {
    if (React.isValidElement(child) && child.type === AgendaAllDayLabel) {
      labelNodes.push(child);
    } else {
      eventNodes.push(child);
    }
  });

  const hasCustomChildren = eventNodes.length > 0;
  const maxRow = layoutItems.reduce((m, item) => Math.max(m, item.row), -1);
  const gridHeight = isExpanded
    ? Math.max(32, (hasCustomChildren ? Math.max(maxRow + 1, 1) : 1) * ALL_DAY_ROW_HEIGHT + 8)
    : 32;

  const toggleAria = isExpanded
    ? (collapseLabel ?? ag?.labels.collapseAllDay ?? 'Collapse all-day events')
    : (expandLabel ?? ag?.labels.expandAllDay ?? 'Expand all-day events');
  const formatCount = collapsedLabel ?? ag?.labels.allDayCount ?? ((n: number) => `${n} events`);

  return (
    <Row
      align="stretch"
      gapPx={0}
      className={className}
      dataAttrs={{
        slot: 'agenda-all-day-section',
        expanded: isExpanded || undefined,
      }}
      style={composeStyles(
        {
          layout: {
            width: pct(100),
            minHeight: px(32),
            flexShrink: 0,
            position: 'relative',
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
      <Row
        justify="end"
        align="center"
        gapPx={0}
        dataAttrs={{ slot: 'agenda-all-day-gutter' }}
        style={{
          layout: {
            width: px(AGENDA_TIME_COLUMN_WIDTH),
            flexShrink: 0,
            padding: insets(0, 6, 0, 4),
          },
          border: {
            width: 0,
            style: 'solid',
            color: transparentColor,
            sides: atEnd(rtl, { width: 1, color: colorToken('separator') }),
          },
        }}
      >
        <Pressable
          ariaLabel={toggleAria}
          ariaExpanded={isExpanded}
          onActivate={() => ag?.toggleAllDayExpanded()}
          dataAttrs={{ expanded: isExpanded || undefined }}
          style={{
            layout: {
              display: 'inline-flex',
              direction: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: px(3),
              minWidth: px(20),
              height: px(22),
              padding: insets(0, 4),
            },
            material: new SolidMaterial(transparentColor),
            corners: corners(4),
            cursor: 'pointer',
            states: {
              hover: { material: new SolidMaterial(colorToken('surfaceHover')) },
            },
          }}
        >
          <Box
            style={{
              transform: { rotateDeg: isExpanded ? 0 : rtl ? 90 : -90 },
              transitionMs: 150,
            }}
          >
            <KgxIcon name="chevron-down" size={11} color={colorToken('textMuted')} />
          </Box>
          {labelNodes.length > 0 ? labelNodes : null}
        </Pressable>
      </Row>

      <AgendaDaysTrack mode="allday" dataSlot="agenda-all-day-days">
        <Box
          style={{
            layout: {
              position: 'relative',
              width: pct(100),
              minHeight: px(gridHeight),
            },
          }}
        >
          <Row
            align="stretch"
            gapPx={0}
            style={{
              layout: {
                position: 'absolute',
                inset: { top: px(0), right: px(0), bottom: px(0), left: px(0) },
              },
              pointerEvents: 'none',
            }}
          >
            {renderedDays.map((d, idx) => (
              <Box
                key={d.toString()}
                dataAttrs={{ weekend: isWeekendDate(d) || undefined }}
                style={{
                  layout: {
                    width: pct(100 / Math.max(1, renderedDays.length)),
                    flexShrink: 0,
                  },
                  ...(isWeekendDate(d) ? { material: weekendBackground() } : {}),
                  ...(idx > 0
                    ? {
                        border: {
                          width: 0,
                          style: 'solid',
                          color: transparentColor,
                          sides: atStart(rtl, { width: 1, color: colorToken('separator') }),
                        },
                      }
                    : {}),
                }}
              />
            ))}
          </Row>

          {isExpanded ? (
            hasCustomChildren ? (
              eventNodes
            ) : (
              layoutItems.map((item) => (
                <AgendaAllDayEvent
                  key={item.event.id}
                  event={item.event}
                  colStart={item.colStart}
                  colSpan={item.colSpan}
                  row={item.row}
                />
              ))
            )
          ) : (
            <Row
              align="center"
              gapPx={0}
              style={{
                layout: {
                  width: pct(100),
                  minHeight: px(32),
                  padding: insets(4, 0),
                },
              }}
            >
              {renderedDays.map((d, idx) => {
                const count = counts[idx] ?? 0;
                return (
                  <Box
                    key={d.toString()}
                    style={{
                      layout: {
                        width: pct(100 / Math.max(1, renderedDays.length)),
                        flexShrink: 0,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      },
                    }}
                  >
                    {count > 0 ? (
                      <Text size={compact ? 10 : 11} tone="muted">
                        {formatCount(count)}
                      </Text>
                    ) : null}
                  </Box>
                );
              })}
            </Row>
          )}
        </Box>
      </AgendaDaysTrack>
    </Row>
  );
}
