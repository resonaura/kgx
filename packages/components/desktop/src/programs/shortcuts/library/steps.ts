/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { actionOf } from '../actions/index.js';
import { newId, type Ref, type Step, type Words } from './types.js';

export type Steps = readonly Step[];
export interface Span {
  readonly from: number;
  /** The one after the last. */
  readonly to: number;
}

/** A step with all that belongs to it: a block goes from its beginning to its end. */
export function spanOf(steps: Steps, id: string): Span | null {
  const at = steps.findIndex((one) => one.id === id);
  const step = steps[at];
  if (!step) return null;
  if (step.block === undefined) return { from: at, to: at + 1 };
  const from = steps.findIndex((one) => one.block === step.block);
  const end = steps.findLastIndex((one) => one.block === step.block);
  return { from, to: end + 1 };
}

/** How deep each step stands in the blocks around it. */
export function depthsOf(steps: Steps): readonly number[] {
  let depth = 0;
  return steps.map(({ block, part }) => {
    if (block === undefined) return depth;
    if (part === undefined) {
      depth += 1;
      return depth - 1;
    }
    if (part === 'end') depth = Math.max(0, depth - 1);
    return part === 'end' ? depth : Math.max(0, depth - 1);
  });
}

/** Whether a step gives a value to those after it. */
export function givesValue(step: Step): boolean {
  const action = actionOf(step.action);
  if (!action?.gives) return false;
  return action.block ? step.part === 'end' : step.part === undefined;
}

/** The loops that a place is in, the innermost first. */
export function loopsAt(steps: Steps, at: number): readonly Step[] {
  const open: Step[] = [];
  for (const step of steps.slice(0, at)) {
    const kind = actionOf(step.action)?.block;
    if (kind !== 'repeat' && kind !== 'each') continue;
    if (step.part === undefined) open.unshift(step);
    else if (step.part === 'end') open.shift();
  }
  return open;
}

/**
 * What a step can use: the values of those before it that are sure to have run or that stand in the
 * same branch, the nearest first.
 */
export function valuesAt(steps: Steps, at: number): readonly Ref[] {
  const found: Ref[] = [];
  const names = new Set<string>();
  // Values in a block that is closed already are not seen, but for what the block itself gives.
  let closed = 0;
  let beside = false;
  for (let index = at - 1; index >= 0; index -= 1) {
    const step = steps[index];
    if (!step) continue;
    if (step.part === 'end') {
      if (closed === 0 && givesValue(step)) found.push({ of: 'step', id: step.id });
      closed += 1;
    } else if (step.block !== undefined && step.part === undefined) {
      if (closed > 0) closed -= 1;
      else {
        beside = false;
        const kind = actionOf(step.action)?.block;
        if (kind === 'each') found.push({ of: 'item', id: step.id });
        if (kind === 'each' || kind === 'repeat') found.push({ of: 'index', id: step.id });
      }
    } else if (step.part !== undefined) {
      // Above `Otherwise` is the other branch, which has not run.
      if (closed === 0) beside = true;
    } else if (closed === 0 && !beside && givesValue(step)) found.push({ of: 'step', id: step.id });
    const [name] = step.values.name ?? [];
    if (
      (step.action === 'set' || step.action === 'add') &&
      typeof name === 'string' &&
      name.trim() !== ''
    )
      names.add(name.trim());
  }
  return [...found, ...[...names].map((id): Ref => ({ of: 'variable', id }))];
}

/** Every variable that some step sets. */
export const variablesIn = (steps: Steps): readonly string[] => [
  ...new Set(
    steps.flatMap(({ action, values }) => {
      const [name] = values.name ?? [];
      return (action === 'set' || action === 'add') &&
        typeof name === 'string' &&
        name.trim() !== ''
        ? [name.trim()]
        : [];
    }),
  ),
];

/** Takes values away that no step above gives any more. */
export function sound(steps: Steps): Steps {
  return steps.map((step, at) => {
    const good = (word: string | Ref): boolean => {
      if (typeof word === 'string' || !['step', 'item', 'index'].includes(word.of)) return true;
      const from = steps.findIndex((one) => one.id === word.id);
      return from >= 0 && from < at;
    };
    const kept = Object.entries(step.values).map(([name, words]): readonly [string, Words] => [
      name,
      words.every(good) ? words : words.filter(good),
    ]);
    return kept.every(([name, words]) => step.values[name] === words)
      ? step
      : { ...step, values: Object.fromEntries(kept) };
  });
}

/** The steps that an action begins with; a block brings its parts and its end. */
export function newSteps(
  steps: Steps,
  at: number,
  id: string,
  words: { readonly menu: readonly string[] },
): Steps {
  const action = actionOf(id);
  if (!action) return [];
  const [nearest] = valuesAt(steps, at);
  const flow = action.params.find(({ kind }) => kind === 'flow');
  const values: Record<string, Words> = {};
  if (flow && nearest) values[flow.id] = [nearest];
  const first: Step = { id: newId(), action: id, values };
  if (!action.block) return [first];
  const block = newId();
  const part = (which: 'else' | 'case' | 'end', title?: string): Step => ({
    id: newId(),
    action: id,
    values: title === undefined ? {} : { title: [title] },
    block,
    part: which,
  });
  const middle =
    action.block === 'if'
      ? [part('else')]
      : action.block === 'menu'
        ? words.menu.map((title) => part('case', title))
        : [];
  return [{ ...first, block }, ...middle, part('end')];
}

/** Puts steps at a place. A menu keeps its first choice at its top, so nothing goes between them. */
export function placed(steps: Steps, at: number, added: Steps): Steps {
  let where = Math.max(0, Math.min(steps.length, at));
  const before = steps[where - 1];
  if (before && actionOf(before.action)?.block === 'menu' && before.part === undefined) where += 1;
  return sound(steps.toSpliced(where, 0, ...added));
}

export function without(steps: Steps, id: string): Steps {
  const step = steps.find((one) => one.id === id);
  if (step?.part === 'else') return sound(steps.filter((one) => one.id !== id));
  if (step?.part === 'case') {
    // A choice goes with what it does. The last one stays, for a menu needs one.
    const from = steps.indexOf(step);
    const next = steps.findIndex((one, at) => at > from && one.block === step.block);
    const others = steps.filter((one) => one.block === step.block && one.part === 'case').length;
    return others < 2 || next < 0 ? steps : sound(steps.toSpliced(from, next - from));
  }
  const span = spanOf(steps, id);
  return span ? sound(steps.toSpliced(span.from, span.to - span.from)) : steps;
}

/** Moves a step, or all of its block, before the step that stands at `to`. */
export function moved(steps: Steps, id: string, to: number): Steps {
  const span = spanOf(steps, id);
  if (!span || (to >= span.from && to <= span.to)) return steps;
  const taken = steps.slice(span.from, span.to);
  const rest = steps.toSpliced(span.from, taken.length);
  return placed(rest, to > span.from ? to - taken.length : to, taken);
}

/** The same steps again under new names, with the values among them bound to the new ones. */
export function copied(steps: Steps): Steps {
  const names = new Map<string, string>();
  const nameOf = (id: string): string => {
    const known = names.get(id) ?? newId();
    names.set(id, known);
    return known;
  };
  for (const { id } of steps) nameOf(id);
  const word = (one: string | Ref): string | Ref =>
    typeof one !== 'string' && one.id !== undefined && names.has(one.id)
      ? { ...one, id: nameOf(one.id) }
      : one;
  return steps.map((step) => ({
    ...step,
    id: nameOf(step.id),
    values: Object.fromEntries(
      Object.entries(step.values).map(([key, words]) => [key, words.map(word)]),
    ),
    ...(step.block === undefined ? {} : { block: nameOf(step.block) }),
  }));
}

export function doubled(steps: Steps, id: string): Steps {
  const span = spanOf(steps, id);
  return span ? steps.toSpliced(span.to, 0, ...copied(steps.slice(span.from, span.to))) : steps;
}

/** Adds a choice to a menu, after the ones that it has. */
export function withCase(steps: Steps, block: string, title: string): Steps {
  const end = steps.findIndex((one) => one.block === block && one.part === 'end');
  const first = steps.find((one) => one.block === block);
  if (end < 0 || !first) return steps;
  return steps.toSpliced(end, 0, {
    id: newId(),
    action: first.action,
    values: { title: [title] },
    block,
    part: 'case',
  });
}

/** Gives an If its `Otherwise` back. */
export function withElse(steps: Steps, block: string): Steps {
  const parts = steps.filter((one) => one.block === block);
  const end = steps.findIndex((one) => one.block === block && one.part === 'end');
  const [first] = parts;
  if (!first || end < 0 || parts.some(({ part }) => part === 'else')) return steps;
  return steps.toSpliced(end, 0, {
    id: newId(),
    action: first.action,
    values: {},
    block,
    part: 'else',
  });
}
