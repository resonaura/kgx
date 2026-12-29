/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Color } from './library/types.js';

/** Something with a time that is not kept by the calendar, such as a reminder. */
export interface GuestEvent {
  readonly id: string;
  readonly title: string;
  /** Times on the wall. */
  readonly start: number;
  readonly end: number;
  readonly allDay: boolean;
  readonly color: Color;
}

/** Where such things come from. What is done with them is done there. */
export interface Guests {
  readonly events: () => readonly GuestEvent[];
  readonly subscribe: (hear: () => void) => () => void;
  readonly open: (id: string) => void;
  readonly move: (id: string, start: number, allDay: boolean) => void;
}

const MARK = 'guest\n';
export const guestName = (id: string): string => `${MARK}${id}`;
export const guestId = (name: string): string | null =>
  name.startsWith(MARK) ? name.slice(MARK.length) : null;
