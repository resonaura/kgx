/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Message } from '../../../locale/messages.js';
import type { Said, Tell } from '../../../locale/phrase.js';
import type { Glyph } from '../glyphs.js';
import type { Haus } from '../haus.js';
import type { ShortcutsHost } from '../host.js';
import type { Content } from '../engine/items.js';
import type { Hue } from '../library/types.js';

export const CATEGORIES = ['scripting', 'system', 'apps', 'web', 'text'] as const;
export type Category = (typeof CATEGORIES)[number];
export const CATEGORY_NAMES: Readonly<Record<Category, Message>> = {
  scripting: 'Scripting',
  system: 'System & Shell',
  apps: 'App Actions',
  web: 'Web & Files',
  text: 'Text & Numbers',
};

/** Names that are the same in every language. */
type Same = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'PNG' | 'JPEG' | 'WebP' | 'PDF' | 'URL';

/** Where the choices of a parameter come from, when they are not of the action itself. */
export type Source =
  'apps' | 'networks' | 'devices' | 'sounds' | 'scenes' | 'things' | 'shortcuts' | 'variables';

export interface Param {
  readonly id: string;
  readonly name: Message;
  /**
   * `text` is one line and `lines` are several; `flow` is a value of an earlier step, which a new
   * step takes by itself. `choice` is one of `choices` and `from` one of a list of the system.
   */
  readonly kind: 'text' | 'lines' | 'code' | 'number' | 'flow' | 'choice' | 'from';
  readonly choices?: readonly (readonly [id: string, name: Message | Same])[];
  readonly source?: Source;
  /** What it is where nothing is written. */
  readonly initial?: string;
  readonly least?: number;
  readonly most?: number;
  /** It has no sense beside these values: `{ is: ['empty'] }` hides it for that choice. */
  readonly unless?: { readonly param: string; readonly is: readonly string[] };
}

/** The parameters of a step, with the values in the place of what they are bound to. */
export interface Given {
  readonly content: (id: string) => Content;
  readonly text: (id: string) => string;
  /** Fails where it is no number. */
  readonly number: (id: string) => number;
  /** Without words around it. */
  readonly choice: (id: string) => string;
}

export interface Work {
  readonly host: ShortcutsHost;
  readonly haus: Haus;
  readonly signal: AbortSignal;
  readonly t: Tell;
  readonly locale: string;
  readonly now: () => number;
  readonly variables: Map<string, Content>;
  /** Scripts and commands are allowed. */
  readonly scripts: boolean;
  readonly name: string;
  readonly run: (shortcut: string, input: Content) => Promise<Content>;
}

export interface Action {
  readonly id: string;
  readonly name: Message;
  readonly category: Category;
  /** The program whose action it is. */
  readonly app?: string;
  readonly glyph: Glyph;
  readonly hue: Hue;
  /** The sentence of the step: `Wait {seconds} seconds`. Parameters that are not in it stand below. */
  readonly line: Message;
  readonly params: readonly Param[];
  /** What the value is called that it gives. */
  readonly gives?: Message;
  /** Begins a block of steps that ends with a step of its own. */
  readonly block?: 'if' | 'repeat' | 'each' | 'menu';
  /** What it is, for those that look for it: words beside its name. */
  readonly about: Message;
  readonly run?: (given: Given, work: Work) => Content | void | Promise<Content | void>;
}

/** What went wrong, in words that the system can say in any language. */
export class Trouble extends Error {
  constructor(readonly said: Said) {
    super(typeof said === 'string' ? said : said.text);
    this.name = 'Trouble';
  }
}
/** The person or an action ended the shortcut. */
export class Halt extends Error {
  constructor(
    readonly output: Content = [],
    /** An action ended it, and not the person. */
    readonly meant = false,
  ) {
    super('halt');
    this.name = 'Halt';
  }
}
