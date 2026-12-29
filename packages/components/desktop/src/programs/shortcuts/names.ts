/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { isMessage } from '../../locale/messages.js';
import type { Tell } from '../../locale/phrase.js';
import { actionOf, paramOf } from './actions/index.js';
import type { Ref, Step, Trigger, Words } from './library/types.js';

const told = (name: string, t: Tell): string => (isMessage(name) ? t(name) : name);

/** What a value is called that a step gives. The end of a block gives what the block does. */
export function outputName(step: Step, steps: readonly Step[], t: Tell): string | null {
  const own =
    step.part === 'end'
      ? steps.find((one) => one.block === step.block && one.part === undefined)
      : step;
  if (!own || (step.part !== undefined && step.part !== 'end')) return null;
  const action = actionOf(own.action);
  if (!action?.gives || (action.block && step.part !== 'end')) return null;
  const renamed = step.values.called?.[0];
  return typeof renamed === 'string' && renamed !== '' ? renamed : t(action.gives);
}

/** The words on the pill of a value. */
export function refName({ of, id = '', key }: Ref, steps: readonly Step[], t: Tell): string {
  const plain = (): string => {
    switch (of) {
      case 'step': {
        const step = steps.find((one) => one.id === id);
        return (step && outputName(step, steps, t)) ?? t('Missing Value');
      }
      case 'variable':
        return id;
      case 'input':
        return t('Shortcut Input');
      case 'item':
        return t('Repeat Item');
      case 'index':
        return t('Repeat Index');
      case 'date':
        return t('Current Date');
      case 'clipboard':
        return t('Clipboard');
      default:
        return '';
    }
  };
  return key ? `${plain()} · ${key}` : plain();
}

export interface Named {
  readonly name: (source: string, id: string) => string;
}

/** What a parameter says in the sentence of its step. */
export function valueText(
  action: string,
  id: string,
  words: Words | undefined,
  steps: readonly Step[],
  t: Tell,
  named?: Named,
): string {
  const param = paramOf(action, id);
  const all = words ?? (param?.initial === undefined ? [] : [param.initial]);
  return all
    .map((word) => {
      if (typeof word !== 'string') return refName(word, steps, t);
      const choice = param?.choices?.find(([one]) => one === word)?.[1];
      if (choice !== undefined) return told(choice, t);
      return param?.source && named ? named.name(param.source, word) : word;
    })
    .join('');
}

/** The pieces of the sentence of an action: words, and the parameters among them. */
export function lineParts(line: string): readonly (string | { readonly param: string })[] {
  return line
    .split(/(\{\w+\})/)
    .filter((part) => part !== '')
    .map((part) => (/^\{\w+\}$/.test(part) ? { param: part.slice(1, -1) } : part));
}

export const countName = (count: number, t: Tell): string =>
  count === 0 ? t('No Actions') : t('Actions: {count}', { count });

const dayNames = (locale: string, days: readonly number[]): string => {
  const format = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' });
  // The fifth of January 2026 is a Monday.
  return new Intl.ListFormat(locale, { type: 'unit', style: 'short' }).format(
    days.map((day) => format.format(Date.UTC(2026, 0, 5 + day))),
  );
};
const ORDER = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;

/** When an automation runs, in a sentence. */
export function triggerText(
  trigger: Trigger,
  t: Tell,
  locale: string,
  clock: (minutes: number) => string,
  app: (id: string) => string,
): string {
  switch (trigger.kind) {
    case 'time': {
      const [hours = 0, minutes = 0] = trigger.at.split(':').map(Number);
      const time = clock(hours * 60 + minutes);
      if (trigger.days.length === 0 || trigger.days.length === 7)
        return t('Every day at {time}', { time });
      const days = ORDER.flatMap((day, at) => (trigger.days.includes(day) ? [at] : []));
      return t('{days} at {time}', { days: dayNames(locale, days), time });
    }
    case 'app':
      return t(trigger.when === 'open' ? 'When {name} opens' : 'When {name} closes', {
        name: app(trigger.app),
      });
    case 'focus':
      return t(
        trigger.when === 'on' ? 'When Do Not Disturb turns on' : 'When Do Not Disturb turns off',
      );
    case 'wifi': {
      const name = trigger.network || t('any network');
      return t(trigger.when === 'join' ? 'When {name} is joined' : 'When {name} is left', { name });
    }
    case 'battery': {
      const level = `${trigger.level}%`;
      if (trigger.when === 'charge') return t('When the charger is connected');
      return t(
        trigger.when === 'below'
          ? 'When the battery falls below {level}'
          : 'When the battery rises above {level}',
        { level },
      );
    }
    case 'device': {
      const name = trigger.device || t('any device');
      return t(trigger.when === 'join' ? 'When {name} connects' : 'When {name} disconnects', {
        name,
      });
    }
    default:
      return '';
  }
}
