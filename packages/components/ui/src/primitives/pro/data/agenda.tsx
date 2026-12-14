/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  mixColor,
  pct,
  SolidMaterial,
  type UiStyleSpec,
} from '@kgx/ir';
import { composeStyles } from '../../../styles/sheet.js';
import { useKgxUi } from '../../context.js';
import { Pressable, Row, Stack, Text } from '../../elements.js';
import { KgxIcon } from '../../icons/lucide.js';
import { Button } from '../../kit/button.js';
import { useControllable } from '../../kit/controllable.js';
import { SegmentedControl } from '../../kit/segments.js';
import {
  CalendarDate,
  formatMonthHeading,
  parseDateOptional,
  today,
  type DateValue,
  type WeekdayName,
} from '../../date/model.js';
import {
  AgendaContext,
  AgendaDayColumns,
  AgendaEventCard,
  AgendaMonthCell,
  AgendaMonthEvent,
  AgendaMonthGrid,
  toDate,
  useAgenda,
  type AgendaCtx,
  type AgendaEvent,
  type AgendaView,
} from './agenda-views.js';

export {
  AgendaDayColumns,
  AgendaEventCard,
  AgendaMonthCell,
  AgendaMonthEvent,
  useAgenda,
  type AgendaCtx,
  type AgendaEvent,
  type AgendaView,
};

export interface AgendaProps {
  readonly id?: string;
  readonly events?: readonly AgendaEvent[];
  readonly view?: AgendaView;
  readonly defaultView?: AgendaView;
  readonly onViewChange?: (view: AgendaView) => void;
  readonly date?: DateValue;
  readonly defaultDate?: DateValue;
  readonly onDateChange?: (date: CalendarDate) => void;
  readonly selectedEventId?: string | null;
  readonly onEventSelect?: (event: AgendaEvent) => void;
  readonly onEventCreate?: (draft: {
    readonly start: Date;
    readonly end: Date;
    readonly allDay?: boolean;
  }) => void;
  readonly onEventMove?: (event: AgendaEvent, start: Date, end: Date) => void;
  readonly onEventResize?: (event: AgendaEvent, start: Date, end: Date) => void;
  readonly onEventDelete?: (eventId: string) => void;
  readonly startHour?: number;
  readonly endHour?: number;
  readonly slotDuration?: number;
  readonly defaultEventDuration?: number;
  readonly firstDayOfWeek?: WeekdayName;
  readonly hourCycle?: 12 | 24;
  readonly locale?: string;
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function AgendaRoot({
  id,
  events = [],
  view: controlledView,
  defaultView = 'week',
  onViewChange,
  date: controlledDate,
  defaultDate,
  onDateChange,
  selectedEventId,
  onEventSelect,
  onEventCreate,
  onEventMove,
  onEventResize,
  onEventDelete,
  startHour = 8,
  endHour = 19,
  defaultEventDuration = 60,
  firstDayOfWeek = 'sun',
  hourCycle = 12,
  locale,
  'aria-label': ariaLabel = 'Agenda',
  className,
  style,
  children,
}: AgendaProps): React.ReactElement {
  const { theme } = useKgxUi();
  const [view, setView] = useControllable<AgendaView>(controlledView, defaultView, onViewChange);
  const parseCal = (v?: DateValue): CalendarDate => {
    if (!v) return today();
    const parsed = parseDateOptional(v);
    if (parsed) return parsed;
    if (typeof v === 'string') {
      const d = new Date(v);
      if (!Number.isNaN(d.getTime()))
        return new CalendarDate(d.getFullYear(), d.getMonth() + 1, d.getDate());
    }
    return today();
  };
  const [internalDate, setInternalDate] = React.useState<CalendarDate>(() => parseCal(defaultDate));
  const currentDate = controlledDate !== undefined ? parseCal(controlledDate) : internalDate;
  const setDate = React.useCallback(
    (d: CalendarDate) => {
      if (controlledDate === undefined) setInternalDate(d);
      onDateChange?.(d);
    },
    [controlledDate, onDateChange],
  );

  const navigate = (dir: -1 | 1) => {
    if (view === 'month') setDate(currentDate.add({ months: dir }));
    else if (view === 'week') setDate(currentDate.add({ days: dir * 7 }));
    else if (view === '3day') setDate(currentDate.add({ days: dir * 3 }));
    else setDate(currentDate.add({ days: dir }));
  };

  const createEventAt = (date: CalendarDate, hour = startHour) => {
    const start = new Date(date.year, date.month - 1, date.day, hour, 0, 0);
    const end = new Date(start.getTime() + defaultEventDuration * 60_000);
    onEventCreate?.({ start, end, allDay: false });
  };

  const moveEvent = (eventId: string, deltaMinutes: number) => {
    const ev = events.find((e) => e.id === eventId);
    if (!ev) return;
    const s = new Date(toDate(ev.start).getTime() + deltaMinutes * 60_000);
    const e = new Date(toDate(ev.end).getTime() + deltaMinutes * 60_000);
    onEventMove?.(ev, s, e);
  };

  const resizeEvent = (eventId: string, deltaMinutes: number) => {
    const ev = events.find((e) => e.id === eventId);
    if (!ev) return;
    const s = toDate(ev.start);
    const e = new Date(
      Math.max(s.getTime() + 15 * 60_000, toDate(ev.end).getTime() + deltaMinutes * 60_000),
    );
    onEventResize?.(ev, s, e);
  };

  return (
    <AgendaContext.Provider
      value={{
        view,
        setView,
        currentDate,
        setDate,
        events,
        selectedEventId,
        startHour,
        endHour,
        firstDayOfWeek,
        hourCycle,
        locale,
        navigate,
        goToday: () => setDate(today()),
        selectEvent: (ev) => onEventSelect?.(ev),
        createEventAt,
        moveEvent,
        resizeEvent,
        deleteEvent: (eid) => onEventDelete?.(eid),
      }}
    >
      <Stack
        id={id}
        role="region"
        ariaLabel={ariaLabel}
        gapPx={12}
        className={className}
        dataKind="agenda"
        style={composeStyles(
          {
            layout: { width: pct(100), padding: insets(14) },
            material: new SolidMaterial(colorToken('card')),
            corners: corners(theme.palette.radii.card),
            border: { width: 1, style: 'solid', color: colorToken('border') },
          },
          style,
        )}
      >
        {children ?? (
          <>
            <AgendaHeader>
              <Row align="center" gapPx={6}>
                <AgendaNavButton slot="previous" />
                <AgendaTodayButton />
                <AgendaNavButton slot="next" />
                <AgendaHeading />
              </Row>
              <AgendaViewSelector />
            </AgendaHeader>
            {view === 'month' ? (
              <AgendaMonthGrid />
            ) : (
              <>
                <AgendaAllDaySection />
                <AgendaDayColumns />
              </>
            )}
          </>
        )}
      </Stack>
    </AgendaContext.Provider>
  );
}

export function AgendaHeader({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Row justify="between" align="center" gapPx={10} wrap className={className} style={style}>
      {children}
    </Row>
  );
}

export function AgendaHeading({
  className,
  style,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const ag = React.useContext(AgendaContext);
  const d = ag?.currentDate ?? today();
  return (
    <Text size={15} weight={600} tone="primary" className={className} style={style}>
      {formatMonthHeading(d.year, d.month, ag?.locale)}
    </Text>
  );
}

export function AgendaNavButton({
  slot = 'previous',
}: {
  readonly slot?: 'previous' | 'next';
}): React.ReactElement {
  const ag = React.useContext(AgendaContext);
  return (
    <Button
      size="sm"
      variant="outline"
      isIconOnly
      aria-label={slot === 'next' ? 'Next' : 'Previous'}
      onPress={() => ag?.navigate(slot === 'next' ? 1 : -1)}
    >
      <KgxIcon name={slot === 'next' ? 'chevron-right' : 'chevron-left'} size={14} />
    </Button>
  );
}

export function AgendaTodayButton({
  children = 'Today',
}: {
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const ag = React.useContext(AgendaContext);
  return (
    <Button size="sm" variant="secondary" onPress={() => ag?.goToday()}>
      {children}
    </Button>
  );
}

export function AgendaViewSelector(): React.ReactElement {
  const ag = React.useContext(AgendaContext);
  return (
    <SegmentedControl<AgendaView>
      aria-label="Calendar view"
      size="sm"
      value={ag?.view ?? 'week'}
      onValueChange={(v) => ag?.setView(v)}
      items={[
        { value: 'day', label: 'Day' },
        { value: '3day', label: '3-Day' },
        { value: 'week', label: 'Week' },
        { value: 'month', label: 'Month' },
      ]}
    />
  );
}

export function AgendaAllDaySection(): React.ReactElement | null {
  const ag = React.useContext(AgendaContext);
  const allDayEvents = ag?.events.filter((e) => e.allDay) ?? [];
  if (allDayEvents.length === 0) return null;
  return (
    <Row
      gapPx={6}
      wrap
      align="center"
      style={{
        layout: { padding: insets(6, 10) },
        material: new SolidMaterial(colorToken('surfaceSecondary')),
        corners: corners(8),
      }}
    >
      <Text size={11.5} weight={600} tone="muted">
        All Day
      </Text>
      {allDayEvents.map((ev) => (
        <AgendaAllDayEvent key={ev.id} event={ev} />
      ))}
    </Row>
  );
}

export function AgendaAllDayEvent({ event }: { readonly event: AgendaEvent }): React.ReactElement {
  const ag = React.useContext(AgendaContext);
  return (
    <Pressable
      onActivate={() => ag?.selectEvent(event)}
      style={{
        layout: { padding: insets(3, 8) },
        material: new SolidMaterial(mixColor(colorToken('surface'), colorToken('accent'), 0.2)),
        corners: corners(6),
        border: { width: 1, style: 'solid', color: colorToken('accent') },
        cursor: 'pointer',
      }}
    >
      <Text size={12} weight={600} tone="accent">
        {event.title}
      </Text>
    </Pressable>
  );
}

export const Agenda = Object.assign(AgendaRoot, {
  Header: AgendaHeader,
  Heading: AgendaHeading,
  ViewSelector: AgendaViewSelector,
  NavButton: AgendaNavButton,
  TodayButton: AgendaTodayButton,
  AllDaySection: AgendaAllDaySection,
  AllDayEvent: AgendaAllDayEvent,
  DayColumns: AgendaDayColumns,
  Event: AgendaEventCard,
  MonthCell: AgendaMonthCell,
  MonthSpanningEvent: AgendaMonthEvent,
  MonthEvent: AgendaMonthEvent,
});
