/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/**
 * Kitchen timers, without a screen, a platform or a clock of their own. Every presentation reads
 * the same state and sends the same orders: a phone, a TV, and a watch through a phone.
 */

export interface Timer {
  readonly id: string;
  readonly name: string;
  /** All times are in milliseconds. */
  readonly length: number;
  /** What is left while it does not run. */
  readonly left: number;
  /** When it will be done. Only while it runs, so nothing has to change every second. */
  readonly endsAt?: number;
}

export type TimerPhase = 'ready' | 'running' | 'paused' | 'done';

/**
 * What somebody wants, and not a toggle: an order that arrives late or twice does no harm.
 */
export type TimerOrder =
  | { readonly id: string; readonly want: 'run' | 'pause' | 'reset' }
  | { readonly id: string; readonly want: 'length'; readonly length: number };

export const MINUTE = 60_000;
export const LIMITS = { min: MINUTE, max: 180 * MINUTE } as const;

export const leftOf = ({ left, endsAt }: Timer, now: number): number =>
  Math.max(0, endsAt === undefined ? left : endsAt - now);

export function phaseOf(timer: Timer, now: number): TimerPhase {
  const left = leftOf(timer, now);
  if (left === 0) return 'done';
  if (timer.endsAt !== undefined) return 'running';
  return left === timer.length ? 'ready' : 'paused';
}

/** 65 seconds are 1:05. A second counts until it is over, so it says 0:00 only at the end. */
export function clock(milliseconds: number): string {
  const seconds = Math.ceil(milliseconds / 1000);
  const [hours, minutes] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60];
  const two = (value: number) => String(value).padStart(2, '0');
  return hours > 0
    ? `${hours}:${two(minutes)}:${two(seconds % 60)}`
    : `${minutes}:${two(seconds % 60)}`;
}

const WORDS: Readonly<Record<TimerPhase, string>> = {
  ready: 'Ready',
  running: 'Running',
  paused: 'Paused',
  done: 'Done',
};

/** The state in words. Colour alone says nothing to many. */
export const describe = (timer: Timer, now: number): string => {
  const phase = phaseOf(timer, now);
  return phase === 'done' ? WORDS.done : `${WORDS[phase]}, ${clock(leftOf(timer, now))}`;
};

/** What pressing the timer itself should order. */
export function nextOrder(timer: Timer, now: number): TimerOrder {
  const want = { ready: 'run', paused: 'run', running: 'pause', done: 'reset' } as const;
  return { id: timer.id, want: want[phaseOf(timer, now)] };
}

export function applyOrder(timer: Timer, order: TimerOrder, now: number): Timer {
  const { endsAt: _endsAt, ...still } = timer;
  switch (order.want) {
    case 'run': {
      const phase = phaseOf(timer, now);
      return phase === 'running' || phase === 'done'
        ? timer
        : { ...still, endsAt: now + timer.left };
    }
    case 'pause':
      return timer.endsAt === undefined ? timer : { ...still, left: leftOf(timer, now) };
    case 'reset':
      return { ...still, left: timer.length };
    case 'length': {
      const length = Math.min(LIMITS.max, Math.max(LIMITS.min, order.length));
      return { ...still, length, left: length };
    }
  }
}

/** The one owner of the timers. Any number of screens can look at it at once. */
export class Timers {
  private state: readonly Timer[];
  private readonly listeners = new Set<() => void>();

  constructor(
    timers: readonly Timer[],
    readonly now: () => number = Date.now,
  ) {
    this.state = timers;
  }

  readonly getSnapshot = (): readonly Timer[] => this.state;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  /** An order for a timer that is gone changes nothing. */
  readonly act = (order: TimerOrder): void => {
    const next = this.state.map((timer) =>
      timer.id === order.id ? applyOrder(timer, order, this.now()) : timer,
    );
    if (next.every((timer, index) => timer === this.state[index])) return;
    this.state = next;
    for (const listener of this.listeners) listener();
  };
}

/** What a watch gets: names and times, and the version of this contract. */
export interface TimerGlance {
  readonly v: 1;
  readonly timers: readonly Timer[];
}

export const glance = (timers: readonly Timer[]): TimerGlance => ({ v: 1, timers });

/** Reads an order that came from a watch. Anything else is nothing. */
export function readOrder(value: unknown): TimerOrder | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const { id, want, length } = value as Record<string, unknown>;
  if (typeof id !== 'string' || !id || id.length > 64) return undefined;
  if (want === 'run' || want === 'pause' || want === 'reset') return { id, want };
  return want === 'length' && typeof length === 'number' && Number.isFinite(length)
    ? { id, want, length }
    : undefined;
}

export const SAMPLE: readonly Timer[] = [
  { id: 'tea', name: 'Tea', length: 4 * MINUTE, left: 4 * MINUTE },
  { id: 'pasta', name: 'Pasta', length: 11 * MINUTE, left: 11 * MINUTE },
  { id: 'bread', name: 'Bread', length: 45 * MINUTE, left: 45 * MINUTE },
  { id: 'eggs', name: 'Eggs', length: 7 * MINUTE, left: 7 * MINUTE },
];
