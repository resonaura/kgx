/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Kept } from '../../keep/kept.js';
import type { CalculatorKept, FormulaLine } from '../kept.js';
import type { CalculatorRates } from '../model/units.js';
import { answer, type Answered } from './lines.js';

export const MOST_LINES = 100;

/** The lines with formulas, and what they come to. */
export class FormulasSession {
  private last:
    | {
        readonly formulas: readonly FormulaLine[];
        readonly sliders: CalculatorKept['sliders'];
        readonly rates: CalculatorRates | null;
        readonly answers: readonly Answered[];
      }
    | undefined;

  constructor(
    private readonly kept: Kept<CalculatorKept>,
    private readonly rates: () => CalculatorRates | null,
    /** A line is another now. */
    private readonly written: () => void = () => undefined,
  ) {}

  get lines(): readonly FormulaLine[] {
    return this.kept.state().formulas;
  }

  /** One for each line. They are counted again only when something has changed. */
  get answers(): readonly Answered[] {
    const { formulas, sliders } = this.kept.state();
    const rates = this.rates();
    const { last } = this;
    if (last && last.formulas === formulas && last.sliders === sliders && last.rates === rates) {
      return last.answers;
    }
    const answers = answer(
      formulas.map(({ text }) => text),
      sliders,
      rates,
    );
    this.last = { formulas, sliders, rates, answers };
    return answers;
  }

  /** Whether a line may be about money. */
  money(): boolean {
    return this.lines.some(({ text }) =>
      /[$€£¥₴]|\b[A-Z]{3}\s+(in|to)\b|\s(in|to)\s+[A-Z]{3}\b/.test(text),
    );
  }

  private set(change: (lines: readonly FormulaLine[]) => readonly FormulaLine[]): void {
    this.kept.set((state) => ({ ...state, formulas: change(state.formulas) }));
  }

  readonly write = (id: number, text: string): void => {
    this.set((lines) => lines.map((line) => (line.id === id ? { ...line, text } : line)));
    this.written();
  };

  /** Puts a new line under this one, or at the end. Gives its number. */
  add(under?: number, text = ''): number {
    const { lines } = this;
    if (lines.length >= MOST_LINES) return under ?? lines.at(-1)?.id ?? 1;
    const id = Math.max(0, ...lines.map((line) => line.id)) + 1;
    const at = lines.findIndex((line) => line.id === under);
    const place = at < 0 ? lines.length : at + 1;
    this.set(() => [...lines.slice(0, place), { id, text, hidden: false }, ...lines.slice(place)]);
    return id;
  }

  /** The last line only becomes empty. Gives the number of the line that is there now. */
  remove(id: number): number {
    const { lines } = this;
    if (lines.length < 2) {
      this.write(id, '');
      return id;
    }
    const at = lines.findIndex((line) => line.id === id);
    this.set(() => lines.filter((line) => line.id !== id));
    return this.lines[Math.max(0, at - 1)]?.id ?? id;
  }

  readonly hide = (id: number): void =>
    this.set((lines) =>
      lines.map((line) => (line.id === id ? { ...line, hidden: !line.hidden } : line)),
    );

  readonly clear = (): void => this.set(() => [{ id: 1, text: '', hidden: false }]);

  readonly slide = (name: string, value: number): void =>
    this.kept.set((state) => ({ ...state, sliders: { ...state.sliders, [name]: value } }));
}
