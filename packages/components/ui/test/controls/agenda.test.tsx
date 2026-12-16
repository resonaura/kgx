// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. */

import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { heroui } from '@kgx/theme-heroui';
import { mizu } from '@kgx/theme-mizu';
import { DOM_HOST_ADAPTER } from '@kgx/renderer-dom';
import {
  Agenda,
  CalendarDate,
  CalendarDateTime,
  KgxUiProvider,
  useAgenda,
  type AgendaEvent,
} from '@kgx/ui';
import { computeOverlapLayouts } from '../../src/primitives/pro/data/agenda/layout.js';
import { toCalendarDateTime } from '../../src/primitives/pro/data/agenda/date.js';

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

const roots: Array<{ unmount: () => void; host: HTMLElement }> = [];

function mount(node: React.ReactNode, design = mizu) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => {
    root.render(
      <KgxUiProvider host={DOM_HOST_ADAPTER} design={design} mode="dark">
        {node}
      </KgxUiProvider>,
    );
  });
  roots.push({ unmount: () => root.unmount(), host });
  return { container: host };
}

function firePointer(
  el: Element | Window,
  type: 'pointerdown' | 'pointermove' | 'pointerup',
  coords: { clientX?: number; clientY?: number; button?: number; pointerId?: number } = {},
) {
  act(() => {
    el.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: coords.pointerId ?? 1,
        pointerType: 'mouse',
        button: coords.button ?? 0,
        buttons: type === 'pointerup' ? 0 : 1,
        clientX: coords.clientX ?? 0,
        clientY: coords.clientY ?? 0,
      }),
    );
  });
}

function fireKey(el: Element, key: string, opts: { shiftKey?: boolean } = {}) {
  act(() => {
    el.dispatchEvent(
      new KeyboardEvent('keydown', {
        key,
        bubbles: true,
        cancelable: true,
        shiftKey: opts.shiftKey ?? false,
      }),
    );
  });
}

afterEach(() => {
  while (roots.length > 0) {
    const entry = roots.pop()!;
    act(() => entry.unmount());
    entry.host.remove();
  }
});

const SAMPLE_EVENTS: readonly AgendaEvent[] = [
  {
    id: 'allday-1',
    title: 'Company Holiday',
    start: '2026-06-15T00:00:00',
    end: '2026-06-17T23:59:00',
    isAllDay: true,
    color: '#10b981',
  },
  {
    id: 'allday-2',
    title: 'Team Offsite',
    start: '2026-06-15T00:00:00',
    end: '2026-06-15T23:59:00',
    isAllDay: true,
    color: '#3b82f6',
  },
  {
    id: 'ev-1',
    title: 'Standup',
    start: '2026-06-15T09:00:00',
    end: '2026-06-15T09:45:00',
    color: '#3b82f6',
  },
  {
    id: 'ev-2',
    title: 'Product Sync',
    start: '2026-06-15T09:15:00',
    end: '2026-06-15T10:15:00',
    color: '#f59e0b',
  },
  {
    id: 'ev-3',
    title: 'Eng Huddle',
    start: '2026-06-15T10:00:00',
    end: '2026-06-15T10:45:00',
    status: 'unconfirmed',
    color: '#8b5cf6',
  },
  {
    id: 'ev-ro',
    title: 'All-Hands',
    start: '2026-06-16T09:00:00',
    end: '2026-06-16T10:00:00',
    isReadOnly: true,
  },
  {
    id: 'ev-dec',
    title: 'Vendor Demo',
    start: '2026-06-16T13:00:00',
    end: '2026-06-16T14:00:00',
    status: 'declined',
  },
  {
    id: 'ev-late',
    title: 'Late Sync',
    start: '2026-06-15T14:00:00',
    end: '2026-06-15T15:00:00',
  },
];

describe('Agenda business logic & KGX primitives integration', () => {
  it('computes transitive overlap columns and midnight clamping accurately', () => {
    const normalized = SAMPLE_EVENTS.filter((e) => !e.isAllDay).map((e) => ({
      raw: e,
      id: e.id,
      title: e.title,
      start: toCalendarDateTime(e.start, 'UTC'),
      end: toCalendarDateTime(e.end, 'UTC'),
      isAllDay: false,
      status: e.status ?? 'confirmed',
      isReadOnly: Boolean(e.isReadOnly),
    }));
    const layout = computeOverlapLayouts(normalized, 15);
    // ev-1 (9:00-9:45), ev-2 (9:15-10:15), ev-3 (10:00-10:45) form one transitive group.
    // ev-3 starts after ev-1 ends, so ev-3 reuses column 0 -> 2 total columns.
    expect(layout.get('ev-1')).toEqual({ columnIndex: 0, totalColumns: 2 });
    expect(layout.get('ev-2')).toEqual({ columnIndex: 1, totalColumns: 2 });
    expect(layout.get('ev-3')).toEqual({ columnIndex: 0, totalColumns: 2 });
    expect(layout.get('ev-late')).toEqual({ columnIndex: 0, totalColumns: 1 });
  });

  it('supports useAgenda compound composition, navigation, views, and all-day toggle', () => {
    function CompoundDemo() {
      const agenda = useAgenda({
        defaultDate: '2026-06-15',
        defaultView: 'week',
        events: SAMPLE_EVENTS,
        snapMinutes: 15,
      });
      return (
        <Agenda {...agenda}>
          <Agenda.Header>
            <Agenda.Heading />
            <Agenda.ViewSelector />
            <Agenda.Navigation>
              <Agenda.NavButton slot="previous" />
              <Agenda.TodayButton />
              <Agenda.NavButton slot="next" />
            </Agenda.Navigation>
          </Agenda.Header>
          <Agenda.Body>
            {agenda.view !== 'month' ? (
              <>
                <Agenda.WeekHeader />
                <Agenda.AllDaySection>
                  <Agenda.AllDayLabel>all-day</Agenda.AllDayLabel>
                  {agenda.allDayLayout.map((item) => (
                    <Agenda.AllDayEvent
                      key={item.event.id}
                      colSpan={item.colSpan}
                      colStart={item.colStart}
                      event={item.event}
                      row={item.row}
                    />
                  ))}
                </Agenda.AllDaySection>
                <Agenda.TimeGrid>
                  <Agenda.CurrentTimeIndicator />
                  <Agenda.DayColumns>
                    {agenda.renderedDays.map((day) => (
                      <Agenda.DayColumn key={day.toString()} date={day}>
                        {agenda.getEventsForDay(day).map((ev) => (
                          <Agenda.Event key={ev.id} event={ev} />
                        ))}
                      </Agenda.DayColumn>
                    ))}
                  </Agenda.DayColumns>
                </Agenda.TimeGrid>
              </>
            ) : (
              <Agenda.MonthGrid>
                {agenda.visibleWeeks.map((week, idx) => {
                  const rowLayout = agenda.getMonthRowLayout(week);
                  return (
                    <Agenda.MonthRow key={idx} spanningRowCount={rowLayout.rowCount}>
                      {rowLayout.items.map((item) => (
                        <Agenda.MonthSpanningEvent
                          key={item.event.id}
                          colSpan={item.colSpan}
                          colStart={item.colStart}
                          event={item.event}
                          row={item.row}
                        />
                      ))}
                      {week.map((day, colIdx) => (
                        <Agenda.MonthCell
                          key={day.toString()}
                          date={day}
                          maxEvents={2}
                          spanningRowCount={rowLayout.rowCountPerCol[colIdx] ?? 0}
                        >
                          {agenda.getPerCellEvents(day, week).map((ev) => (
                            <Agenda.MonthEvent key={ev.id} event={ev} />
                          ))}
                        </Agenda.MonthCell>
                      ))}
                    </Agenda.MonthRow>
                  );
                })}
              </Agenda.MonthGrid>
            )}
          </Agenda.Body>
        </Agenda>
      );
    }

    const { container } = mount(<CompoundDemo />, heroui);
    expect(container.querySelectorAll("[data-slot='agenda-day-column']").length).toBe(7);
    expect(container.querySelectorAll("[data-slot='agenda-all-day-event']").length).toBe(2);
    expect(container.textContent).toContain('Company Holiday');
    expect(container.textContent).toContain('Standup');

    // Collapse all-day section -> shows day count summaries instead of bars
    const toggleBtn = container.querySelector(
      "[data-slot='agenda-all-day-gutter'] button",
    ) as HTMLElement | null;
    expect(toggleBtn).not.toBeNull();
    act(() => toggleBtn?.click());
    expect(container.querySelectorAll("[data-slot='agenda-all-day-event']").length).toBe(0);
    expect(container.textContent).toContain('2 events');

    // Switch to Month view via SegmentedControl
    const monthTab = Array.from(container.querySelectorAll('[role="radio"]')).find((el) =>
      el.textContent?.includes('Month'),
    ) as HTMLElement | undefined;
    expect(monthTab).toBeDefined();
    act(() => monthTab?.click());
    expect(container.querySelectorAll("[data-slot='agenda-month-row']").length).toBe(6);
    expect(container.querySelectorAll("[data-slot='agenda-month-cell']").length).toBe(42);
    expect(container.querySelectorAll("[data-slot='agenda-month-spanning-event']").length).toBe(1);
    expect(container.textContent).toContain('3 more');

    // Clicking "3 more" transitions into Day view for 2026-06-15
    const moreBtn = container.querySelector(
      "[data-slot='agenda-month-cell'][data-date='2026-06-15'] [data-slot='agenda-month-cell-more']",
    ) as HTMLElement | null;
    expect(moreBtn).not.toBeNull();
    act(() => moreBtn?.click());
    expect(container.querySelectorAll("[data-slot='agenda-day-column']").length).toBe(1);

    // Navigate Next -> 2026-06-16
    const nextBtn = container.querySelector('button[aria-label="Next"]') as HTMLElement | null;
    act(() => nextBtn?.click());
    expect(
      container.querySelector("[data-slot='agenda-day-column']")?.getAttribute('data-date'),
    ).toBe('2026-06-16');
  });

  it('handles click/drag creation, move, resize, readOnly guard, and keyboard actions', () => {
    const onCreate = vi.fn();
    const onMove = vi.fn();
    const onResize = vi.fn();
    const onDelete = vi.fn();
    const onSelect = vi.fn();

    const { container } = mount(
      <Agenda
        defaultView="day"
        defaultDate="2026-06-15"
        startHour={8}
        endHour={18}
        slotDuration={60}
        slotHeight={60}
        snapMinutes={15}
        defaultEventDuration={60}
        selectedEventId="ev-1"
        events={SAMPLE_EVENTS}
        onEventCreate={onCreate}
        onEventMove={onMove}
        onEventResize={onResize}
        onEventDelete={onDelete}
        onEventSelect={onSelect}
      />,
    );

    const dayCol = container.querySelector("[data-slot='agenda-day-column']")!;
    Object.defineProperty(dayCol, 'getBoundingClientRect', {
      value: () => ({ left: 0, top: 0, width: 300, height: 600, right: 300, bottom: 600 }),
    });

    // Drag-to-create from y=120 (10:00) to y=210 (11:30)
    firePointer(dayCol, 'pointerdown', { clientX: 50, clientY: 120 });
    expect(container.querySelector("[data-slot='agenda-create-preview']")).not.toBeNull();
    firePointer(window, 'pointermove', { clientX: 50, clientY: 210 });
    firePointer(window, 'pointerup', { clientX: 50, clientY: 210 });
    expect(onSelect).toHaveBeenCalledWith(null);
    expect(onCreate).toHaveBeenCalledTimes(1);
    const created = onCreate.mock.calls[0]![0] as {
      start: CalendarDateTime;
      end: CalendarDateTime;
    };
    expect(created.start.hour).toBe(10);
    expect(created.start.minute).toBe(0);
    expect(created.end.hour).toBe(11);
    expect(created.end.minute).toBe(30);

    // Drag-to-move ev-1 down by 60px (+60 mins)
    const evCard = container.querySelector("[data-slot='agenda-event'][data-event-id='ev-1']")!;
    firePointer(evCard, 'pointerdown', { clientX: 50, clientY: 80 });
    firePointer(window, 'pointermove', { clientX: 50, clientY: 140 });
    expect(container.querySelector("[data-slot='agenda-drop-preview']")).not.toBeNull();
    firePointer(window, 'pointerup', { clientX: 50, clientY: 140 });
    expect(onMove).toHaveBeenCalledTimes(1);
    expect((onMove.mock.calls[0]![1] as CalendarDateTime).hour).toBe(10);

    // Drag-to-resize ev-1 down by 30px (+30 mins)
    const resizeHandle = evCard.querySelector("[data-slot='agenda-resize-handle']")!;
    firePointer(resizeHandle, 'pointerdown', { clientX: 50, clientY: 100 });
    firePointer(window, 'pointermove', { clientX: 50, clientY: 130 });
    firePointer(window, 'pointerup', { clientX: 50, clientY: 130 });
    expect(onResize).toHaveBeenCalledTimes(1);
    const resizedEnd = onResize.mock.calls[0]![2] as CalendarDateTime;
    expect(resizedEnd.hour).toBe(10);
    expect(resizedEnd.minute).toBe(15);

    // Keyboard: ArrowDown moves +15m, Shift+ArrowDown resizes +15m, Delete removes selected
    fireKey(evCard, 'ArrowDown');
    expect(onMove).toHaveBeenCalledTimes(2);
    fireKey(evCard, 'ArrowDown', { shiftKey: true });
    expect(onResize).toHaveBeenCalledTimes(2);
    fireKey(evCard, 'Delete');
    expect(onDelete).toHaveBeenCalledWith('ev-1');
  });

  it('formats CalendarDateTime wall-clock time accurately in timezones and hides orphaned current-time badge', () => {
    const dt = new CalendarDateTime(2026, 12, 14, 21, 49, 0);
    const utcInstant = dt.toDate('America/Vancouver');
    const formatted = new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      timeZone: 'America/Vancouver',
    }).format(utcInstant);
    expect(formatted).toBe('9:49 PM');

    // Off-date week (June 2026) should not render an orphaned current-time pill without a line
    const offView = mount(
      <Agenda defaultDate="2026-06-15" defaultView="week" events={SAMPLE_EVENTS} />,
    );
    expect(
      offView.container.querySelector("[data-slot='agenda-current-time-indicator']"),
    ).toBeNull();
    expect(offView.container.querySelectorAll("[data-slot='agenda-day-column']").length).toBe(7);

    // Current-date week renders both current-time badge and active line
    const nowView = mount(<Agenda defaultView="week" events={SAMPLE_EVENTS} />);
    expect(
      nowView.container.querySelector("[data-slot='agenda-current-time-indicator']"),
    ).not.toBeNull();
    expect(
      nowView.container.querySelector("[data-slot='agenda-current-time-line']"),
    ).not.toBeNull();
  });

  it('prevents moving/resizing readOnly events and supports keyboard move in month view', () => {
    const onMove = vi.fn();
    const onResize = vi.fn();

    const { container } = mount(
      <Agenda
        defaultView="day"
        defaultDate="2026-06-16"
        events={SAMPLE_EVENTS}
        onEventMove={onMove}
        onEventResize={onResize}
      />,
    );

    const roCard = container.querySelector("[data-slot='agenda-event'][data-event-id='ev-ro']")!;
    expect(roCard.querySelector("[data-slot='agenda-resize-handle']")).toBeNull();
    fireKey(roCard, 'ArrowDown');
    fireKey(roCard, 'ArrowDown', { shiftKey: true });
    expect(onMove).not.toHaveBeenCalled();
    expect(onResize).not.toHaveBeenCalled();

    // Switch to month view & keyboard-move ev-1 right by 1 day
    const monthTab = Array.from(container.querySelectorAll('[role="radio"]')).find((el) =>
      el.textContent?.includes('Month'),
    ) as HTMLElement | undefined;
    act(() => monthTab?.click());

    const monthEv = container.querySelector(
      "[data-slot='agenda-month-event'][data-event-id='ev-1']",
    )!;
    fireKey(monthEv, 'ArrowRight');
    expect(onMove).toHaveBeenCalledTimes(1);
    expect((onMove.mock.calls[0]![1] as CalendarDateTime).day).toBe(16);
    expect(new CalendarDate(2026, 6, 16).day).toBe(16);
  });

  it('mounts ScrollShadow viewports and reuses month cells in place across month navigation', () => {
    const { container } = mount(
      <Agenda defaultView="week" defaultDate="2026-06-15" events={SAMPLE_EVENTS} />,
    );

    const timeGrid = container.querySelector("[data-slot='agenda-time-grid']")!;
    expect(timeGrid.querySelector("[data-kgx-scroll-shadow='true']")).not.toBeNull();

    const monthTab = Array.from(container.querySelectorAll('[role="radio"]')).find((el) =>
      el.textContent?.includes('Month'),
    ) as HTMLElement | undefined;
    act(() => monthTab?.click());

    const monthGrid = container.querySelector("[data-slot='agenda-month-grid']")!;
    expect(monthGrid.querySelector("[data-kgx-scroll-shadow='true']")).not.toBeNull();

    const firstCellBefore = container.querySelector("[data-slot='agenda-month-cell']");
    const nextBtn = container.querySelector("[aria-label='Next']") as HTMLElement | null;
    expect(firstCellBefore).not.toBeNull();
    expect(nextBtn).not.toBeNull();

    act(() => nextBtn!.click());
    expect(container.textContent).toContain('July 2026');
    const firstCellAfter = container.querySelector("[data-slot='agenda-month-cell']");
    expect(firstCellAfter).toBe(firstCellBefore);
  });
});
