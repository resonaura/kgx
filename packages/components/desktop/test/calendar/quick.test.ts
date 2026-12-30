/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
import { expect, it, vi } from 'vitest';
import type { HostKeyEvent } from '@kgx/host';
import { createMemoryStore } from '../../src/mocks/index.js';
import { CalendarSession, openCalendar } from '../../src/programs/calendar/index.js';
import { calendarKeys } from '../../src/programs/calendar/keys.js';
import { eventMenu } from '../../src/programs/calendar/menus.js';
import { DAY, HOUR } from '../../src/programs/calendar/time/zone.js';
import { placeBeside } from '../../src/programs/calendar/view/beside.js';

const TODAY = Date.UTC(2026, 11, 30);
const openLink = vi.fn();
const start = () =>
  new CalendarSession(
    openCalendar(createMemoryStore()),
    { open: async () => [], save: async () => undefined, openLink },
    () => TODAY + 10 * HOUR,
    'UTC',
  );
const events = (session: CalendarSession) =>
  session.store
    .state()
    .events.map(({ title, start: from, end }) => [title, from.slice(5, 16), end.slice(5, 16)]);
const press = (session: CalendarSession, key: string, more: Partial<HostKeyEvent> = {}) =>
  calendarKeys(session, {
    key,
    target: null,
    currentTarget: null,
    preventDefault: () => undefined,
    stopPropagation: () => undefined,
    ...more,
  });

it('writes a new event as its line says, and takes it back as one step', () => {
  const session = start();
  session.create();
  session.quick.type('Lunch tomorrow at 1 pm');
  expect(session.view.state().day).toBe(TODAY + DAY);
  session.quick.add();
  expect(events(session)).toEqual([['Lunch', '12-31T13:00', '12-31T14:00']]);
  session.undo();
  expect(events(session)).toEqual([]);
});

it('keeps the place that was drawn unless the line has another', () => {
  const session = start();
  session.create(TODAY + 3 * DAY + 15 * HOUR, TODAY + 3 * DAY + 17 * HOUR);
  session.quick.type('Tea');
  session.quick.change({ place: 'Kitchen' });
  expect(session.view.state().quick?.draft).toMatchObject({
    title: 'Tea',
    start: '2027-01-02T15:00:00',
    end: '2027-01-02T17:00:00',
  });
  session.quick.type('Tea monday');
  session.quick.add();
  expect(events(session)).toEqual([['Tea', '01-04T15:00', '01-04T17:00']]);
  expect(session.store.state().events[0]?.place).toBe('Kitchen');
});

it('makes a whole day of a day alone where no hour was chosen', () => {
  const session = start();
  session.create();
  session.quick.type('Holiday 5 January');
  session.quick.add();
  expect(events(session)).toEqual([['Holiday', '01-05', '01-06']]);
});

it('loses nothing that was typed, and keeps nothing that was not', () => {
  const session = start();
  session.create();
  session.quick.leave();
  expect(events(session)).toEqual([]);
  session.create(TODAY + 9 * HOUR, TODAY + 10 * HOUR);
  session.quick.type('Call');
  session.quick.leave();
  expect(events(session)).toEqual([['Call', '12-30T09:00', '12-30T10:00']]);
  session.create();
  session.quick.type('Never');
  expect(press(session, 'Escape')).toBe(true);
  expect(events(session)).toHaveLength(1);
});

it('copies, cuts and pastes with the keys', () => {
  const session = start();
  session.create(TODAY + 9 * HOUR, TODAY + 10 * HOUR);
  session.quick.type('Call');
  session.quick.add();
  expect(press(session, 'ArrowDown')).toBe(true);
  expect(press(session, 'c', { metaKey: true })).toBe(true);
  session.set({ day: TODAY + 7 * DAY });
  expect(press(session, 'v', { metaKey: true })).toBe(true);
  expect(events(session)).toEqual([
    ['Call', '12-30T09:00', '12-30T10:00'],
    ['Call', '01-06T09:00', '01-06T10:00'],
  ]);
  session.set({ day: TODAY });
  press(session, 'ArrowDown');
  expect(press(session, 'd', { metaKey: true })).toBe(true);
  expect(events(session).at(-1)).toEqual(['Call', '12-30T10:00', '12-30T11:00']);
  press(session, 'ArrowDown');
  expect(press(session, 'Delete')).toBe(true);
  expect(events(session)).toHaveLength(2);
});

it('leaves the keys alone while a field or a dialog has them', () => {
  const session = start();
  session.create();
  for (const key of ['ArrowLeft', 'Enter', 'Backspace']) expect(press(session, key)).toBe(false);
  expect(press(session, 'v', { metaKey: true })).toBe(false);
  session.quick.detail();
  expect(press(session, 'Escape')).toBe(false);
  expect(session.view.state().dialog?.kind).toBe('event');
});

it('goes from month to month without skipping a short one', () => {
  const session = start();
  session.prefer({ view: 'month' });
  session.set({ day: Date.UTC(2027, 0, 31) });
  session.turn(1);
  expect(session.view.state().day).toBe(Date.UTC(2027, 1, 28));
  session.prefer({ view: 'year' });
  session.turn(-1);
  expect(session.view.state().day).toBe(Date.UTC(2026, 1, 28));
});

it('has the whole year where the year is looked at', () => {
  const session = start();
  session.create(Date.UTC(2026, 1, 3, 9), Date.UTC(2026, 1, 3, 10));
  session.quick.type('Early');
  session.quick.add();
  session.set({ day: TODAY });
  expect(session.around()).toHaveLength(0);
  session.prefer({ view: 'year' });
  expect(session.around()).toHaveLength(1);
});

it('leads to the place of an event, and puts it into another calendar', () => {
  const session = start();
  session.create(TODAY + 9 * HOUR, TODAY + 10 * HOUR);
  session.quick.type('Call');
  session.quick.change({ place: 'Pier 7' });
  session.quick.add();
  const [one] = session.around();
  if (!one) throw new Error('no event');
  for (const item of eventMenu(session, one))
    if (typeof item === 'object' && 'onSelect' in item && item.label === 'Show in Maps')
      item.onSelect?.();
  expect(openLink).toHaveBeenCalledWith('geo:0,0?q=Pier%207');
  session.reassign(one, 'work');
  expect(session.store.state().events[0]?.calendar).toBe('work');
});

it('puts a card where it hides nothing of the event', () => {
  const area = { x: 200, y: 50, width: 900, height: 600 };
  const card = { width: 292, height: 200 };
  const of = (x: number, y: number, width = 100) => ({ x, y, width, height: 60 });
  expect(placeBeside(area, of(300, 150), card)).toEqual({ left: 210, top: 90 });
  expect(placeBeside(area, of(950, 150), card)).toEqual({ left: 448, top: 90 });
  expect(placeBeside(area, of(300, 640), card).top).toBe(390);
  expect(placeBeside(area, of(210, 150, 880), card).left).toBe(598);
  expect(placeBeside(area, null, card).top).toBe(10);
});
