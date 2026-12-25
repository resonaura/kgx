/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createValue, type Value } from '../../core/value.js';
import type { Kept } from '../keep/kept.js';
import { FormulasSession } from './formulas/session.js';
import { MOST_PAST, noKept, type CalculatorKept, type Mode } from './kept.js';
import {
  letterOf,
  NO_CODE,
  pressCode,
  showCode,
  turnBit,
  type Base,
  type Code,
} from './model/code.js';
import { depthOf, showTokens } from './model/expression.js';
import { readNumber, showNumber, showTyped } from './model/numbers.js';
import { lowered, NO_STACK, pressStack, pushNumber, type Stack } from './model/stack.js';
import { NO_SUM, pressKey, put, ready, worth, type Sum } from './model/sum.js';
import { convertUnits, CURRENCY, pairOf, type CalculatorRates } from './model/units.js';

export interface CalculatorHost {
  readonly copy: (text: string) => void;
  /** Null where the clipboard has no text. */
  readonly paste: () => Promise<string | null>;
  /** What currencies are worth today. It is asked for only when a person converts them. */
  readonly rates?: (signal: AbortSignal) => Promise<CalculatorRates>;
}

/** What is counted now. */
export interface Work {
  readonly sum: Sum;
  readonly stack: Stack;
  readonly code: Code;
  /** The last whole number was divided by zero. */
  readonly broken: boolean;
}

export interface Shown {
  /** The other functions of the keys. */
  readonly second: boolean;
  readonly rates: CalculatorRates | null;
  /** Why there are no rates. */
  readonly problem: string | null;
  readonly loading: boolean;
}

const NO_WORK: Work = { sum: NO_SUM, stack: NO_STACK, code: NO_CODE, broken: false };
const DEEPEST = 100;

/** All that the calculator does, apart from its picture. */
export class CalculatorSession {
  readonly work: Value<Work> = createValue(NO_WORK);
  readonly shown: Value<Shown> = createValue<Shown>({
    second: false,
    rates: null,
    problem: null,
    loading: false,
  });
  readonly formulas: FormulasSession;
  private before: readonly Work[] = [];
  private after: readonly Work[] = [];
  private readonly ending = new AbortController();

  constructor(
    readonly host: CalculatorHost,
    readonly kept: Kept<CalculatorKept> = noKept(),
    private readonly now: () => number = Date.now,
  ) {
    this.formulas = new FormulasSession(
      kept,
      () => this.shown.state().rates,
      () => this.askRates(),
    );
    this.askRates();
  }

  get state(): CalculatorKept {
    return this.kept.state();
  }

  /** In which of the three ways it counts. */
  get way(): 'sum' | 'stack' | 'code' {
    const { mode, stacked } = this.state;
    return mode === 'programmer' ? 'code' : stacked ? 'stack' : 'sum';
  }

  set(change: Partial<CalculatorKept>): void {
    this.kept.set((state) => ({ ...state, ...change }));
    if ('exchange' in change || 'converting' in change || 'mode' in change) this.askRates();
  }

  /** The number goes along into the other mode. */
  private carry(change: Partial<CalculatorKept>): void {
    const { value } = this;
    const from = this.way;
    this.set(change);
    this.shown.set((shown) => ({ ...shown, second: false }));
    if (from === this.way || !Number.isFinite(value)) return;
    this.write((work) => {
      if (this.way === 'code') {
        const whole = BigInt.asUintN(64, BigInt(Math.trunc(value)));
        return { ...work, broken: false, code: { ...NO_CODE, base: work.code.base, value: whole } };
      }
      return this.way === 'stack'
        ? { ...work, stack: value === 0 ? NO_STACK : { numbers: [value], typed: null } }
        : { ...work, sum: value === 0 ? NO_SUM : { ...NO_SUM, tokens: [ready(value)] } };
    });
  }

  readonly turnTo = (mode: Mode): void => this.carry({ mode });
  readonly turnStacked = (): void => {
    this.carry({ stacked: !this.state.stacked });
    if (this.way === 'code') {
      this.write(({ code: { value, base }, ...work }) => ({
        ...work,
        code: { ...NO_CODE, value, base },
      }));
    }
  };
  readonly turnConverting = (): void => this.set({ converting: !this.state.converting });
  readonly turnHistory = (): void => this.set({ history: !this.state.history });
  readonly turnSecond = (): void =>
    this.shown.set((shown) => ({ ...shown, second: !shown.second }));

  /** What the display is worth. */
  get value(): number {
    const { sum, stack, code } = this.work.state();
    if (this.way === 'code') return Number(code.value);
    return this.way === 'stack' ? (lowered(stack).at(-1) ?? 0) : worth(sum, this.state.rad);
  }

  /** The display in letters: large, and what is over it. */
  get text(): { readonly large: string; readonly small: string } {
    const { sum, stack, code, broken } = this.work.state();
    const { state } = this;
    if (this.way === 'code') {
      const waits = code.waits.map(({ value, sign }) =>
        sign === '(' ? sign : `${showCode(value, code.base)} ${sign}`,
      );
      return {
        large: broken ? 'Undefined' : showCode(code.value, code.base),
        small: waits.join(' '),
      };
    }
    if (this.way === 'stack') {
      const { typed } = stack;
      return {
        large: typed === null ? showNumber(this.value, state) : showTyped(typed, state),
        small: '',
      };
    }
    const open = ')'.repeat(Math.max(0, depthOf(sum.tokens)));
    return {
      large: `${showTokens(sum.tokens, state) || '0'}${open}`,
      small: sum.counted ? showTokens(sum.counted, { ...state, places: 15 }) : '',
    };
  }

  /** The numbers above the lowest one, the nearest last. */
  get above(): readonly string[] {
    const { stack, code } = this.work.state();
    if (this.way === 'code') return code.above.map((value) => showCode(value, code.base));
    return lowered(stack)
      .slice(0, -1)
      .map((value) => showNumber(value, this.state));
  }

  /** What the number is as a letter. */
  get letter(): string {
    return letterOf(this.work.state().code.value, this.state.plain);
  }

  private write(change: (work: Work) => Work): void {
    const work = this.work.state();
    const next = change(work);
    if (next === work) return;
    this.before = [...this.before, work].slice(-DEEPEST);
    this.after = [];
    this.work.set(() => next);
  }

  canUndo = (): boolean => this.before.length > 0;
  canRedo = (): boolean => this.after.length > 0;
  readonly undo = (): void => {
    const last = this.before.at(-1);
    if (!last) return;
    this.before = this.before.slice(0, -1);
    this.after = [...this.after, this.work.state()];
    this.work.set(() => last);
  };
  readonly redo = (): void => {
    const next = this.after.at(-1);
    if (!next) return;
    this.after = this.after.slice(0, -1);
    this.before = [...this.before, this.work.state()];
    this.work.set(() => next);
  };

  readonly press = (key: string): void => {
    if (this.remember(key)) return;
    const { rad } = this.state;
    const { sum } = this.work.state();
    this.write((work) => {
      if (this.way === 'stack') return { ...work, stack: pressStack(work.stack, key, rad) };
      if (this.way === 'sum') {
        const next = pressKey(work.sum, key, rad);
        return next === work.sum ? work : { ...work, sum: next };
      }
      const code = pressCode(
        work.broken ? { ...NO_CODE, base: work.code.base } : work.code,
        key,
        this.state.stacked,
      );
      return code
        ? { ...work, code, broken: false }
        : { ...work, code: { ...NO_CODE, base: work.code.base }, broken: true };
    });
    const now = this.work.state().sum;
    if (key === '=' && now !== sum && now.counted && this.way === 'sum') this.keepPast(now);
  };

  private keepPast({ counted }: Sum): void {
    const { value } = this;
    // A number alone is no sum.
    if (!counted || counted.length < 2 || !Number.isFinite(value)) return;
    const { past } = this.state;
    const id = past.reduce((most, one) => Math.max(most, one.id), 0) + 1;
    this.set({
      past: [{ id, at: this.now(), tokens: counted, value }, ...past].slice(0, MOST_PAST),
    });
  }

  /** The keys of the memory. Tells whether it was one. */
  private remember(key: string): boolean {
    const { memory } = this.state;
    if (key === 'mc') this.set({ memory: null });
    else if (key === 'm+' || key === 'm−') {
      const { value } = this;
      if (Number.isFinite(value))
        this.set({ memory: (memory ?? 0) + (key === 'm+' ? value : -value) });
    } else if (key === 'mr') {
      if (memory !== null) this.enter(memory);
    } else return false;
    return true;
  }

  /** Puts a ready number in. */
  enter(value: number): void {
    this.write((work) => {
      if (this.way === 'stack') return { ...work, stack: pushNumber(work.stack, value) };
      if (this.way === 'sum') return { ...work, sum: put(work.sum, ready(value)) };
      const whole = BigInt.asUintN(64, BigInt(Math.trunc(value)));
      return { ...work, broken: false, code: { ...work.code, value: whole, fresh: true } };
    });
  }

  readonly turnBit = (bit: number): void =>
    this.write((work) => ({ ...work, broken: false, code: turnBit(work.code, bit) }));
  readonly setBase = (base: Base): void =>
    this.write((work) => ({ ...work, code: { ...work.code, base, fresh: true } }));

  /** A line of the past is there again, to go on with. */
  readonly restore = (id: number): void => {
    const one = this.state.past.find((sum) => sum.id === id);
    if (!one) return;
    if (this.state.stacked) this.carry({ stacked: false });
    this.write((work) => ({
      ...work,
      sum: { tokens: [ready(one.value)], counted: one.tokens, again: null },
    }));
  };
  readonly forget = (id: number): void =>
    this.set({ past: this.state.past.filter((sum) => sum.id !== id) });
  readonly forgetAll = (): void => this.set({ past: [] });

  readonly copy = (): void => {
    const { large } = this.text;
    this.host.copy(
      this.way === 'code' ? large : showNumber(this.value, { places: 15, commas: false }),
    );
  };
  readonly paste = async (): Promise<void> => {
    const text = (await this.host.paste())?.trim();
    if (!text) return;
    if (this.way === 'code' && /^0x[\da-f]{1,16}$/i.test(text)) {
      const value = BigInt(text);
      this.write((work) => ({ ...work, code: { ...work.code, value, fresh: true } }));
      return;
    }
    const value = readNumber(text);
    if (value !== null) this.enter(value);
  };

  /** What the number is in the other unit; null while that is not known. */
  get converted(): number | null {
    return convertUnits(this.value, this.state.exchange, this.shown.state().rates);
  }
  readonly turnKind = (kind: string): void => this.set({ exchange: pairOf(kind) });
  /** The same unit on both sides says nothing, so they change places then. */
  readonly turnUnit = (side: 'from' | 'to', unit: string): void => {
    const { exchange } = this.state;
    const other = side === 'from' ? 'to' : 'from';
    const same = exchange[other] === unit;
    this.set({
      exchange: { ...exchange, [side]: unit, ...(same ? { [other]: exchange[side] } : {}) },
    });
  };
  /** The number is typed on the other side now, and stays what it is. */
  readonly swap = (): void => {
    const { converted } = this;
    const { exchange } = this.state;
    if (converted !== null && Number.isFinite(converted)) {
      this.write((work) =>
        this.way === 'stack'
          ? {
              ...work,
              stack: { numbers: [...lowered(work.stack).slice(0, -1), converted], typed: null },
            }
          : { ...work, sum: { ...NO_SUM, tokens: [ready(converted)] } },
      );
    }
    this.set({ exchange: { ...exchange, from: exchange.to, to: exchange.from } });
  };

  readonly askRates = (): void => {
    const { mode, converting, exchange } = this.state;
    const { rates: ask } = this.host;
    const { loading, rates } = this.shown.state();
    const wanted =
      mode === 'formulas' ? this.formulas.money() : converting && exchange.kind === CURRENCY;
    if (!wanted || loading || rates) return;
    if (!ask) {
      this.shown.set((shown) => ({ ...shown, problem: 'There are no rates here.' }));
      return;
    }
    this.shown.set((shown) => ({ ...shown, loading: true, problem: null }));
    ask(this.ending.signal).then(
      (found) => this.shown.set((shown) => ({ ...shown, loading: false, rates: found })),
      () =>
        this.shown.set((shown) => ({
          ...shown,
          loading: false,
          problem: 'The rates do not come. Is there a network?',
        })),
    );
  };

  async end(): Promise<void> {
    this.ending.abort();
    await this.kept.flush();
  }
}
