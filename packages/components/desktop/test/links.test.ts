/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { linkTo, readLink, splitLinks } from '../src/programs/links.js';
import {
  CalendarSession,
  firstCalendar,
  followCalendar,
  followNotes,
  firstNotes,
  NotesSession,
  openCalendar,
  openNotes,
} from '../src/programs/index.js';

/** A Friday. */
const NOW = Date.UTC(2026, 11, 25, 13, 20);
const store = () => ({ load: () => null, save: () => undefined });
const now = (): number => NOW;
const nothing = (): undefined => undefined;

const notes = (): NotesSession =>
  new NotesSession(
    openNotes(store(), () => firstNotes(NOW), now),
    { open: async () => [], save: async () => undefined, copy: nothing, openLink: nothing },
    now,
  );
const calendar = (): CalendarSession =>
  new CalendarSession(openCalendar(store(), firstCalendar), {
    open: async () => [],
    save: async () => undefined,
    openLink: nothing,
  });
const follow = (kind: 'event' | 'new-event', name: string) => {
  const session = calendar();
  followCalendar(session, splitLinks([linkTo(kind, name)]).links);
  return session;
};

describe('links to something in a program', () => {
  it('come back as they were, and are told from files', () => {
    const name = 'Buy milk/bread\n50% off ё';
    expect(readLink(linkTo('new-note', name))).toEqual({ kind: 'new-note', name });
    expect(splitLinks(['/home/a.txt', linkTo('page', 'Dock'), 'yuzu:other/x'])).toEqual({
      links: [{ kind: 'page', name: 'Dock' }],
      files: ['/home/a.txt'],
    });
    expect(readLink('yuzu:note/%E0%A4%A')).toBeNull();
    expect(readLink('/yuzu:note/a')).toBeNull();
  });

  it('show a note and write a new one', () => {
    const session = notes();
    const [first] = session.store.state().notes;
    followNotes(session, [{ kind: 'note', name: first?.id ?? '' }]);
    expect(session.note()?.id).toBe(first?.id);
    followNotes(session, [{ kind: 'note', name: 'gone' }]);
    expect(session.note()?.id).toBe(first?.id);
    followNotes(session, [{ kind: 'new-note', name: 'Shopping\nMilk' }]);
    expect(session.note()?.blocks).toMatchObject([
      { kind: 'title', runs: [{ text: 'Shopping' }] },
      { kind: 'body', runs: [{ text: 'Milk' }] },
    ]);
  });

  it('write an event, go to its day and select it', () => {
    const start = Date.UTC(2027, 1, 3, 15);
    const event = { title: 'Dentist', start, end: start + 3_600_000, allDay: false };
    const session = follow('new-event', JSON.stringify(event));
    expect(session.store.state().events.at(-1)).toMatchObject({
      title: 'Dentist',
      start: '2027-02-03T15:00:00',
      end: '2027-02-03T16:00:00',
    });
    expect(session.view.state().day).toBe(Date.UTC(2027, 1, 3));
    expect(session.named()?.what.title).toBe('Dentist');
  });

  it('do nothing where they make no sense', () => {
    const before = calendar().store.state().events.length;
    for (const name of ['', '{', '[]', '{"title":"a","start":5,"end":1}', '{"title":1}'])
      expect(follow('new-event', name).store.state().events).toHaveLength(before);
    expect(follow('event', 'tomorrow').view.state().picked).toBeNull();
  });
});
