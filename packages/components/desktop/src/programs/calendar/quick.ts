/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { draftOf, placed, type Draft } from './library/change.js';
import type { Occurrence } from './library/occur.js';
import type { CalendarSession } from './session.js';
import { whenIn } from './time/when.js';
import { DAY, dayOf, HOUR, readWall, wallAt } from './time/zone.js';

/** The name that a new event has among the others while it is not written yet. */
export const NEW_EVENT = 'new';

/** An event that begins where the person wants it, before it is written. */
export interface Quick {
  /** What was typed, with the time in it. */
  readonly text: string;
  readonly draft: Draft;
  /** Where it was put by hand. A time in the text goes before it. */
  readonly base: Draft;
  /** Nobody chose that place, so a day in the text alone means the whole of it. */
  readonly loose: boolean;
}

const startOf = ({ start }: Draft): number => readWall(start) ?? 0;
const endOf = ({ end }: Draft): number => readWall(end) ?? 0;

/** The draft that a text means: `Lunch tomorrow 1 pm` is Lunch, at that time. */
export function readQuick(
  { base, loose }: Pick<Quick, 'base' | 'loose'>,
  text: string,
  now: number,
  zone: string,
): Draft {
  const day = dayOf(startOf(base));
  // Among the days of today a time that is over is one of tomorrow.
  const found = loose && day === dayOf(now) ? whenIn(text, now) : whenIn(text, now, day);
  if (!found) return { ...base, title: text.trim() };
  const [start, end] = [startOf(base), endOf(base)];
  const whole = found.allDay && (base.allDay || loose);
  // A day alone leaves the hours as they were put.
  const [from, to] =
    found.allDay && !whole
      ? [found.start + (start % DAY), found.start + (start % DAY) + (end - start)]
      : [found.start, found.end];
  const at = placed({ ...base, zone }, from, to, whole, zone);
  return { ...at, title: found.rest };
}

/** Making events without a dialog, and bringing them from one place to another. */
export class QuickEvents {
  private copied: Draft | null = null;

  constructor(private readonly session: CalendarSession) {}

  private get quick(): Quick | null {
    return this.session.view.state().quick;
  }

  begin(draft: Draft, loose: boolean): void {
    this.session.set({ quick: { text: '', draft, base: draft, loose }, picked: null });
  }

  type(text: string): void {
    const { quick, session } = this;
    if (!quick) return;
    const { place, calendar } = quick.draft;
    const read = readQuick(quick, text, wallAt(session.now(), session.zone), session.zone);
    this.show({ ...quick, text, draft: { ...read, place, calendar } });
  }

  /** What is said of it beside its text, and stays when the text changes. */
  change(next: Partial<Pick<Draft, 'place' | 'calendar'>>): void {
    const { quick } = this;
    if (quick) this.show({ ...quick, draft: { ...quick.draft, ...next } });
  }

  /** It was dragged to another time, which goes before the one in its text. */
  put(start: number, end: number): void {
    const { quick, session } = this;
    if (!quick) return;
    const { title, allDay } = quick.draft;
    const last = allDay ? dayOf(Math.max(start, end - 1)) + DAY : end;
    const draft = placed(quick.draft, start, last, allDay, session.zone);
    this.show({ text: title, draft, base: { ...draft, title: '' }, loose: false });
  }

  private show(quick: Quick): void {
    const day = dayOf(startOf(quick.draft));
    const before = this.quick;
    const goes = before !== null && dayOf(startOf(before.draft)) !== day;
    this.session.set({ quick, ...(goes ? { day } : {}) });
  }

  /** Writes it down as it is. */
  add(): void {
    const { quick, session } = this;
    if (!quick) return;
    session.set({ quick: null });
    session.write(quick.draft, null);
  }

  cancel(): void {
    this.session.set({ quick: null });
  }

  /** The person went on to something else. What was typed is not lost. */
  leave(): void {
    if (!this.quick) return;
    if (this.quick.text.trim() === '') this.cancel();
    else this.add();
  }

  /** Goes on in the dialog that has everything. */
  detail(): void {
    const { quick, session } = this;
    if (quick)
      session.set({ quick: null, dialog: { kind: 'event', draft: quick.draft, of: null } });
  }

  // Copies

  canPaste = (): boolean => this.copied !== null;

  copy(one: Occurrence | null = this.session.named()): void {
    if (!one) return;
    const { rule: _rule, ...draft } = draftOf(one.event, one.what);
    // Times on the wall of the person, so that it can be put on any day.
    const { zone } = this.session;
    const own = { ...draft, zone: draft.zone === null ? null : zone };
    this.copied = placed(own, one.start, one.end, one.what.allDay, zone);
  }

  cut(one: Occurrence | null = this.session.named()): void {
    if (!one || this.session.isFixed(one.event)) return;
    this.copy(one);
    this.session.remove(one);
  }

  /** Puts the copy on the day that is looked at, at its own hour. */
  paste(): void {
    const { copied } = this;
    if (!copied) return;
    const start = this.session.view.state().day + (startOf(copied) % DAY);
    this.lay(copied, start, start + endOf(copied) - startOf(copied));
  }

  /** Another one of the same, a little later or where it is dropped. */
  again(one: Occurrence | null = this.session.named(), start?: number, end?: number): void {
    if (!one) return;
    const { rule: _rule, ...draft } = draftOf(one.event, one.what);
    const step = one.what.allDay ? DAY : Math.max(HOUR / 2, one.end - one.start);
    const from = start ?? one.start + step;
    this.lay(draft, from, end ?? from + one.end - one.start);
  }

  private lay(draft: Draft, start: number, end: number): void {
    const { session } = this;
    const { allDay } = draft;
    const last = allDay ? dayOf(Math.max(start, end - 1)) + DAY : end;
    const calendar = session.writable(draft.calendar);
    session.write(placed({ ...draft, calendar }, start, last, allDay, session.zone), null);
  }
}
