/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Message } from '../../../locale/messages.js';
import { phrase, type Said, type Tell } from '../../../locale/phrase.js';
import {
  actionOf,
  Halt,
  Trouble,
  type Action,
  type Given,
  type Param,
  type Work,
} from '../actions/index.js';
import type { Haus } from '../haus.js';
import type { ShortcutsHost } from '../host.js';
import type { Ref, RunStatus, Shortcut, Step, Words } from '../library/types.js';
import { OrderError } from '../shell/orders.js';
import { meets } from './check.js';
import { joined, numberOf, textOf, valueAt, type Content, type Item } from './items.js';

const MOST_STEPS = 100_000;
const DEEPEST = 12;
/** So many steps go by before the rest of the program has its turn. */
const AT_ONCE = 50;

export interface RunOptions {
  readonly host: ShortcutsHost;
  readonly haus: Haus;
  readonly t: Tell;
  readonly locale: string;
  readonly signal: AbortSignal;
  readonly scripts: boolean;
  readonly input?: Content;
  /** Finds a shortcut by its id or its name, for one that runs another. */
  readonly find: (shortcut: string) => Shortcut | undefined;
  readonly now?: () => number;
  /** A step begins. `share` tells how far the shortcut is, and only grows. */
  readonly onStep?: (step: string, share: number) => void;
  readonly onResult?: (step: string, content: Content) => void;
  readonly depth?: number;
}

export interface Outcome {
  readonly status: RunStatus;
  readonly output: Content;
  readonly problem?: Said;
  /** Where it went wrong. */
  readonly step?: string;
}

/** What went wrong, for a person. */
export function saidOf(error: unknown): Said {
  if (error instanceof Trouble) return error.said;
  if (error instanceof OrderError)
    return error.problem === 'missing'
      ? phrase('“{name}” is not there.', { name: error.about })
      : error.problem === 'refused'
        ? 'VoiceOver Utility does not allow shortcuts to control VoiceOver.'
        : 'This computer cannot do that.';
  return error instanceof Error ? error.message : String(error);
}

class Failed extends Error {
  constructor(
    readonly said: Said,
    readonly step: string,
  ) {
    super('failed');
  }
}

class Runner {
  private readonly outputs = new Map<string, Content>();
  private readonly loops = new Map<string, { item: Item | undefined; index: number }>();
  private readonly variables = new Map<string, Content>();
  /** Where the parts of each block are, in their order. */
  private readonly parts = new Map<string, number[]>();
  private count = 0;
  private far = 0;
  private last: Content = [];
  private readonly work: Work;

  constructor(
    private readonly shortcut: Shortcut,
    private readonly options: RunOptions,
  ) {
    const { host, haus, signal, t, locale, scripts, now = Date.now } = options;
    this.work = {
      host,
      haus,
      signal,
      t,
      locale,
      scripts,
      now,
      variables: this.variables,
      name: shortcut.name,
      run: (wanted, input) => this.other(wanted, input),
    };
    shortcut.steps.forEach(({ block, part }, at) => {
      if (block === undefined || part === undefined) return;
      const all = this.parts.get(block) ?? [];
      all.push(at);
      this.parts.set(block, all);
    });
  }

  async all(): Promise<Content> {
    await this.walk(0, this.shortcut.steps.length);
    return this.last;
  }

  private async other(wanted: string, input: Content): Promise<Content> {
    const found = this.options.find(wanted);
    if (!found) throw new Trouble('This shortcut is not there any more.');
    const depth = (this.options.depth ?? 0) + 1;
    if (depth > DEEPEST) throw new Trouble('The shortcuts run each other without an end.');
    const { onStep: _step, onResult: _result, ...options } = this.options;
    const { status, output, problem } = await runShortcut(found, { ...options, input, depth });
    if (status === 'failed') throw new Trouble(problem ?? 'The shortcut could not be run.');
    if (status === 'cancelled') throw new Halt();
    return output;
  }

  private async walk(from: number, to: number): Promise<void> {
    let at = from;
    while (at < to) {
      const step = this.shortcut.steps[at];
      if (!step) return;
      if (this.options.signal.aborted) throw new Halt();
      this.count += 1;
      if (this.count > MOST_STEPS)
        throw new Failed('The shortcut has run too many actions.', step.id);
      if (this.count % AT_ONCE === 0) await new Promise((done) => setTimeout(done, 0));
      this.far = Math.max(this.far, at / this.shortcut.steps.length);
      this.options.onStep?.(step.id, this.far);
      try {
        at = await this.step(step, at);
      } catch (error) {
        if (error instanceof Halt || error instanceof Failed) throw error;
        throw new Failed(saidOf(error), step.id);
      }
    }
  }

  private gave(step: Step, content: Content): void {
    this.outputs.set(step.id, content);
    this.last = content;
    this.options.onResult?.(step.id, content);
  }

  /** Runs a step, with all of its block, and says where to go on. */
  private async step(step: Step, at: number): Promise<number> {
    // A part without its block: whoever wrote this left something out.
    if (step.part !== undefined) return at + 1;
    const action = actionOf(step.action);
    if (!action)
      throw new Trouble(
        phrase('This version does not know the action “{name}”.', { name: step.action }),
      );
    const given = await this.given(step, action);
    if (!action.block || step.block === undefined) {
      const { signal } = this.options;
      const made = await this.unlessStopped(
        Promise.resolve(action.run?.(given, this.work)),
        signal,
      );
      if (made) this.gave(step, made);
      return at + 1;
    }
    const marks = this.parts.get(step.block) ?? [];
    const end = marks.at(-1);
    const closing = end === undefined ? undefined : this.shortcut.steps[end];
    if (end === undefined || closing?.part !== 'end')
      throw new Trouble('This block of actions has no end.');
    const results = await this.block(step, action.block, given, at, marks);
    this.gave(closing, results);
    return end + 1;
  }

  private async block(
    step: Step,
    kind: NonNullable<Action['block']>,
    given: Given,
    at: number,
    marks: readonly number[],
  ): Promise<Content> {
    const end = marks.at(-1) ?? at;
    const inside = async (from: number, to: number): Promise<Content> => {
      this.last = [];
      await this.walk(from, to);
      return this.last;
    };
    if (kind === 'if') {
      const other = marks.find((one) => this.shortcut.steps[one]?.part === 'else') ?? end;
      if (meets(given, this.options.locale)) return inside(at + 1, other);
      return other === end ? [] : inside(other + 1, end);
    }
    if (kind === 'menu') {
      const { host, signal, t } = this.options;
      const cases = marks.slice(0, -1);
      const names = await Promise.all(
        cases.map((one) => this.text(this.shortcut.steps[one]?.values.title)),
      );
      if (cases.length === 0) throw new Trouble('There is nothing to choose from.');
      const { action } = await this.unlessStopped(
        host.ask(
          {
            title: given.text('prompt') || this.shortcut.name,
            choices: names.map((label, index) => ({ id: String(index), label })),
            actions: [{ id: 'cancel', label: t('Cancel'), variant: 'secondary' }],
          },
          signal,
        ),
        signal,
      );
      const chosen = action === null ? undefined : cases[Number(action)];
      if (chosen === undefined) throw new Halt();
      return inside(chosen + 1, marks[marks.indexOf(chosen) + 1] ?? end);
    }
    const items = kind === 'each' ? given.content('input') : null;
    const times = items ? items.length : Math.max(0, Math.floor(given.number('count')));
    const results: Item[] = [];
    for (let index = 0; index < times; index += 1) {
      this.loops.set(step.id, { item: items?.[index], index: index + 1 });
      results.push(...(await inside(at + 1, end)));
      this.count += 1;
      if (this.count > MOST_STEPS) throw new Trouble('The shortcut has run too many actions.');
      if (this.options.signal.aborted) throw new Halt();
    }
    this.loops.delete(step.id);
    return results;
  }

  private unlessStopped<Value>(going: Promise<Value>, signal: AbortSignal): Promise<Value> {
    return new Promise((done, fail) => {
      const stop = (): void => fail(new Halt());
      if (signal.aborted) stop();
      signal.addEventListener('abort', stop, { once: true });
      going.then(done, fail).finally(() => signal.removeEventListener('abort', stop));
    });
  }

  private async refer({ of, id = '', key }: Ref): Promise<Content> {
    const found = async (): Promise<Content> => {
      switch (of) {
        case 'step':
          return this.outputs.get(id) ?? [];
        case 'variable':
          return this.variables.get(id) ?? [];
        case 'input':
          return this.options.input ?? [];
        case 'item': {
          const item = this.loops.get(id)?.item;
          return item === undefined ? [] : [item];
        }
        case 'index':
          return [this.loops.get(id)?.index ?? 0];
        case 'date':
          return [{ type: 'date', at: this.work.now() }];
        case 'clipboard': {
          const text = await this.options.host.clipboard.read();
          return text === null ? [] : [text];
        }
        default:
          return [];
      }
    };
    const content = await found();
    return key ? valueAt(content, key) : content;
  }

  private async content(words: Words | undefined): Promise<Content> {
    if (!words || words.length === 0) return [];
    const [only] = words;
    if (words.length === 1 && typeof only === 'object') return this.refer(only);
    const { locale } = this.options;
    const parts = await Promise.all(
      words.map(async (word) =>
        typeof word === 'string' ? word : joined(await this.refer(word), locale),
      ),
    );
    return [parts.join('')];
  }
  private async text(words: Words | undefined): Promise<string> {
    return joined(await this.content(words), this.options.locale);
  }

  private async given(step: Step, action: Action): Promise<Given> {
    const { locale } = this.options;
    const all = new Map<string, Content>();
    const nameOf = (param: Param): Message => param.name;
    for (const param of action.params) {
      const content = await this.content(step.values[param.id]);
      const bare = content.length === 0 || (content.length === 1 && content[0] === '');
      all.set(
        param.id,
        bare && param.initial !== undefined && step.values[param.id] === undefined
          ? [param.initial]
          : content,
      );
    }
    const content = (id: string): Content => all.get(id) ?? [];
    return {
      content,
      text: (id) => joined(content(id), locale),
      choice: (id) => {
        const [first] = content(id);
        return first === undefined ? '' : textOf(first, locale).trim();
      },
      number: (id) => {
        const param = action.params.find((one) => one.id === id);
        const value = numberOf(content(id));
        if (value === null)
          throw new Trouble(
            phrase('“{name}” has to be a number.', {
              name: this.options.t(param ? nameOf(param) : 'Number'),
            }),
          );
        return Math.min(param?.most ?? Infinity, Math.max(param?.least ?? -Infinity, value));
      },
    };
  }
}

/** Runs a shortcut to its end. It never throws: what went wrong is in the answer. */
export async function runShortcut(shortcut: Shortcut, options: RunOptions): Promise<Outcome> {
  try {
    return { status: 'completed', output: await new Runner(shortcut, options).all() };
  } catch (error) {
    // `Stop Shortcut` ends it well; the person, or a question without an answer, does not.
    if (error instanceof Halt)
      return {
        status: error.meant && !options.signal.aborted ? 'completed' : 'cancelled',
        output: error.output,
      };
    if (error instanceof Failed)
      return { status: 'failed', output: [], problem: error.said, step: error.step };
    return { status: 'failed', output: [], problem: saidOf(error) };
  }
}
