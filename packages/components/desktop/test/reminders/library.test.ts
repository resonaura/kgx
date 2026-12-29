/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import {
  addList,
  addReminder,
  changeReminders,
  finish,
  indent,
  listOf,
  moveReminders,
  removeList,
  removeReminders,
  reopen,
  repeatReminder,
} from '../../src/programs/reminders/library/change.js';
import { nextDue, ringsBetween } from '../../src/programs/reminders/library/due.js';
import { shelfOf } from '../../src/programs/reminders/library/groceries.js';
import { readLine } from '../../src/programs/reminders/library/phrase.js';
import { readRemindersText, writeReminders } from '../../src/programs/reminders/library/read.js';
import { metresBetween, watchSpots } from '../../src/programs/reminders/library/ring.js';
import { firstReminders } from '../../src/programs/reminders/library/samples.js';
import {
  EMPTY_REMINDERS,
  FIRST_LIST,
  NEW_LIST,
  NO_RULES,
  type RemindersLibrary,
} from '../../src/programs/reminders/library/types.js';
import { allTags, countIn, partsOf } from '../../src/programs/reminders/library/view.js';

const NOW = Date.UTC(2026, 5, 10, 9, 30); // A Wednesday.
const put = (
  library: RemindersLibrary,
  title: string,
  more: Parameters<typeof changeReminders>[2] = {},
): readonly [RemindersLibrary, string] =>
  addReminder(library, { list: FIRST_LIST, ...more, title }, NOW);

describe('a line for a reminder', () => {
  it('finds the time in the words and leaves the name', () => {
    expect(readLine('Buy milk tomorrow at 6pm', NOW)).toMatchObject({
      title: 'Buy milk',
      due: '2026-06-11T18:00:00',
    });
    expect(readLine('Купить молоко завтра в 18:00', NOW)).toMatchObject({
      title: 'Купить молоко',
      due: '2026-06-11T18:00:00',
    });
  });

  it('reads how it comes again, and tags', () => {
    const daily = readLine('Take the pills every day at 9:00 #health', NOW);
    expect(daily).toMatchObject({ title: 'Take the pills', tags: ['health'] });
    expect(daily.rule?.every).toBe('daily');
    const monday = readLine('Стендап каждый понедельник', NOW);
    expect(monday).toMatchObject({ title: 'Стендап', due: '2026-06-15' });
    expect(monday.rule?.every).toBe('weekly');
    expect(readLine('Run on weekdays', NOW).rule?.days).toHaveLength(5);
  });

  it('leaves a plain name alone', () => {
    expect(readLine('Call Mira', NOW)).toEqual({
      title: 'Call Mira',
      due: null,
      rule: null,
      tags: [],
    });
  });
});

describe('what is done', () => {
  it('leaves a done one behind and goes to the next time when it comes again', () => {
    const [one, id] = put(EMPTY_REMINDERS, 'Water', { due: '2026-06-08' });
    const again = repeatReminder(one, id, { every: 'weekly', interval: 1, weekStart: 1 }, NOW);
    const after = finish(again, id, NOW, NOW);
    expect(after.reminders).toHaveLength(2);
    expect(after.reminders.find((r) => r.id === id)).toMatchObject({
      due: '2026-06-15',
      done: null,
    });
    expect(after.reminders.find((r) => r.id !== id)).toMatchObject({
      due: '2026-06-08',
      done: NOW,
    });
  });

  it('counts the times that are left and stops after the last', () => {
    const [library, id] = put(EMPTY_REMINDERS, 'Pill', { due: '2026-06-10' });
    const twice = repeatReminder(
      library,
      id,
      { every: 'daily', interval: 1, weekStart: 1, count: 2 },
      NOW,
    );
    const [reminder] = twice.reminders;
    if (!reminder) throw new Error('It is gone.');
    const next = nextDue(reminder, NOW);
    expect(next).toMatchObject({ due: '2026-06-11', rule: { count: 1 } });
    expect(next && nextDue({ ...reminder, ...next }, NOW)).toBeNull();
  });

  it('takes the steps with it, and a step that is open again opens the whole', () => {
    const [a, whole] = put(EMPTY_REMINDERS, 'Talk');
    const [b, step] = put(a, 'Pictures', { parent: whole });
    const done = finish(b, whole, NOW, NOW);
    expect(done.reminders.every((one) => one.done === NOW)).toBe(true);
    expect(reopen(done, step, NOW).reminders.every((one) => one.done === null)).toBe(true);
    expect(removeReminders(b, [whole]).reminders).toHaveLength(0);
  });
});

describe('places in a list', () => {
  it('moves one before another, with its steps', () => {
    const [a, one] = put(EMPTY_REMINDERS, 'One');
    const [b, two] = put(a, 'Two');
    const [c, step] = put(b, 'Step', { parent: two });
    const [d, other] = addList(c, { ...NEW_LIST, name: 'Other' });
    const moved = moveReminders(d, [two], { list: FIRST_LIST, section: null, before: one }, NOW);
    const [part] = partsOf(moved, { place: FIRST_LIST, query: '', tags: [], now: NOW }, NOW);
    expect(part?.reminders.map(({ title }) => title)).toEqual(['Two', 'Step', 'One']);
    const away = moveReminders(d, [two], { list: other, section: null, before: null }, NOW);
    expect(away.reminders.find(({ id }) => id === step)?.list).toBe(other);
  });

  it('keeps steps one deep', () => {
    const [a, one] = put(EMPTY_REMINDERS, 'One');
    const [b, two] = put(a, 'Two');
    const [c, three] = put(b, 'Three', { parent: two });
    const next = indent(c, two, one, NOW);
    expect(next.reminders.find(({ id }) => id === three)?.parent).toBe(one);
  });

  it('sorts groceries onto shelves', () => {
    expect(shelfOf('Молоко')).toBe('grocery:dairy');
    expect(shelfOf('2 kg of apples')).toBe('grocery:produce');
    expect(shelfOf('milk chocolate')).toBe('grocery:snacks');
    expect(shelfOf('A thing')).toBeNull();
    const [library, list] = addList(EMPTY_REMINDERS, {
      ...NEW_LIST,
      name: 'Shop',
      groceries: true,
    });
    const [next] = addReminder(library, { list, title: 'Bread' }, NOW);
    expect(listOf(next, list)?.sections).toEqual([{ id: 'grocery:bakery', name: '' }]);
    expect(next.reminders[0]?.section).toBe('grocery:bakery');
  });

  it('always keeps a list for reminders', () => {
    expect(removeList(EMPTY_REMINDERS, FIRST_LIST)).toBe(EMPTY_REMINDERS);
  });
});

describe('what is seen', () => {
  const [a] = put(EMPTY_REMINDERS, 'Late', { due: '2026-06-09', tags: ['work'] });
  const [b] = put(a, 'Morning', { due: '2026-06-10T10:00:00', flagged: true });
  const [c] = put(b, 'Evening', { due: '2026-06-10T19:00:00', tags: ['work', 'home'] });
  const [d] = put(c, 'Later', { due: '2026-08-01' });
  const [library] = put(d, 'Some day');
  const words = (place: string): readonly string[] =>
    partsOf(library, { place, query: '', tags: [], now: NOW }, NOW).map(({ head }) =>
      head.kind === 'word' ? head.word : head.kind,
    );

  it('puts days under their headings', () => {
    expect(words('today')).toEqual(['Overdue', 'Morning', 'Tonight']);
    expect(words('scheduled')).toEqual(['Overdue', 'day', 'month']);
    expect(
      ['today', 'scheduled', 'all', 'flagged', 'completed'].map((place) =>
        countIn(library, place, NOW),
      ),
    ).toEqual([3, 4, 5, 1, 0]);
  });

  it('finds by words and by several tags', () => {
    const found = (query: string, tags: readonly string[]): readonly string[] =>
      partsOf(library, { place: 'today', query, tags, now: NOW }, NOW).flatMap(({ reminders }) =>
        reminders.map(({ title }) => title),
      );
    expect(found('LATE', [])).toEqual(['Late', 'Later']);
    expect(found('', ['work'])).toEqual(['Late', 'Evening']);
    expect(found('', ['work', 'home'])).toEqual(['Evening']);
    expect(allTags(library)).toEqual(['work', 'home']);
  });

  it('fills a smart list by its rules', () => {
    const [smart, id] = addList(library, {
      ...NEW_LIST,
      name: 'Work',
      rules: { ...NO_RULES, tags: ['work'], date: 'overdue' },
    });
    expect(countIn(smart, id, NOW)).toBe(1);
  });
});

describe('ringing', () => {
  it('rings before the time, at it, and in the morning of a whole day', () => {
    const [a] = put(EMPTY_REMINDERS, 'Timed', { due: '2026-06-10T10:00:00', early: 15 });
    const [library] = put(a, 'Day', { due: '2026-06-10' });
    const at = (hours: number, minutes = 0): number => Date.UTC(2026, 5, 10, hours, minutes);
    const rings = ringsBetween(library.reminders, at(8), at(11), 'UTC', 9 * 60);
    expect(rings.map(({ rings: moment, early }) => [moment, early])).toEqual([
      [at(9, 45), true],
      [at(10), false],
      [at(9), false],
    ]);
  });

  it('rings when the person comes near, and not where they already were', () => {
    const spot = { name: 'Home', latitude: 50.45, longitude: 30.52, when: 'arriving' } as const;
    const [library] = put(EMPTY_REMINDERS, 'Post', { spot });
    const rung: string[] = [];
    const see = watchSpots({ library: () => library, ring: ({ title }) => rung.push(title) });
    see({ latitude: 50.45, longitude: 30.52 });
    see({ latitude: 50.5, longitude: 30.52 });
    expect(rung).toEqual([]);
    see({ latitude: 50.4501, longitude: 30.52 });
    expect(rung).toEqual(['Post']);
    expect(metresBetween(spot, { latitude: 50.46, longitude: 30.52 })).toBeCloseTo(1112, -1);
  });
});

describe('what is saved', () => {
  it('comes back as it was', () => {
    const library = firstReminders(NOW, 'UTC');
    expect(readRemindersText(writeReminders(library))).toEqual(library);
  });

  it('takes what is good of a broken one', () => {
    const read = readRemindersText(
      JSON.stringify({
        reminders: [
          {
            id: 'a',
            title: 'Good',
            list: 'gone',
            due: 'never',
            priority: 9,
            image: 'https://x.test/',
          },
          { title: 'No name of its own' },
          7,
        ],
      }),
    );
    expect(read?.reminders).toHaveLength(1);
    expect(read?.reminders[0]).toMatchObject({
      list: FIRST_LIST,
      due: null,
      priority: 0,
      image: null,
    });
    expect(readRemindersText('{')).toBeNull();
  });
});
