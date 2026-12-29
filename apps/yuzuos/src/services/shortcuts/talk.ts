/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { SystemPromptOptions } from '@kgx/desktop';
import type { Choice } from '@kgx/desktop/programs';
import type { Plain } from '@kgx/yuzu-host';
import { appIdOf } from '../../programs/names.js';
import { fields } from '../bus.js';

/**
 * What Shortcuts and the shell say to each other. The program runs the shortcuts, and asks the shell
 * for what only the shell can do. No other program is listened to.
 */
export const TOPIC = 'yuzu.shortcuts.v1';
export const SHORTCUTS = appIdOf('shortcuts');
/** Longer answers, such as a picture of the screen, lie in a file that the reader removes. */
export const LONG = 400_000;

/** What there is to choose from in the editor. */
export interface Lists {
  readonly networks: readonly Choice[];
  readonly devices: readonly Choice[];
  readonly sounds: readonly Choice[];
}
export const NO_LISTS: Lists = { networks: [], devices: [], sounds: [] };

const text = (value: unknown): string => (typeof value === 'string' ? value : '');
const list = (value: unknown): readonly unknown[] =>
  Array.isArray(value) ? value.slice(0, 1000) : [];

const readChoices = (value: unknown): readonly Choice[] =>
  list(value).flatMap((one) => {
    const { id, name } = fields(one);
    return text(id) === '' ? [] : [{ id: text(id), name: text(name) }];
  });
export function readLists(value: unknown): Lists {
  const { networks, devices, sounds } = fields(value);
  return {
    networks: readChoices(networks),
    devices: readChoices(devices),
    sounds: readChoices(sounds),
  };
}

/** Takes a question out of a message; null where it is none. */
export function readQuestion(value: unknown): SystemPromptOptions | null {
  const { title, description, fields: asked, choices, actions } = fields(value);
  if (typeof title !== 'string') return null;
  return {
    title,
    description: text(description),
    fields: list(asked).flatMap((one) => {
      const { id, label, defaultValue } = fields(one);
      if (text(id) === '') return [];
      return [
        {
          id: text(id),
          defaultValue: text(defaultValue),
          ...(text(label) === '' ? {} : { label: text(label) }),
        },
      ];
    }),
    choices: list(choices).flatMap((one) => {
      const { id, label } = fields(one);
      return text(id) === '' ? [] : [{ id: text(id), label: text(label) }];
    }),
    actions: list(actions).flatMap((one) => {
      const { id, label, variant } = fields(one);
      const looks = (['primary', 'secondary', 'destructive'] as const).find(
        (known) => known === variant,
      );
      return text(id) === ''
        ? []
        : [{ id: text(id), label: text(label), ...(looks ? { variant: looks } : {}) }];
    }),
  };
}

/** The same in a form that goes over a socket: nothing in it is left undefined. */
export const plain = (value: unknown): Plain => {
  const made: Plain = JSON.parse(JSON.stringify(value ?? null));
  return made;
};
