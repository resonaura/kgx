/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { SystemPromptOptions, SystemPromptResult } from '../../core/system-dialogs.js';
import type { TimeLocale } from '../../locale/state.js';
import type { Doc } from './engine/items.js';
import type { Order } from './shell/orders.js';

export type Switch = 'on' | 'off' | 'toggle';

/** A thing to choose in a parameter: a program, a network, a scene. */
export interface Choice {
  readonly id: string;
  readonly name: string;
}

export interface Price {
  readonly symbol: string;
  readonly name: string;
  readonly price: number;
  readonly before: number;
  readonly currency: string;
  /** It is made up, for nobody has given a key. */
  readonly simulated: boolean;
}

export interface WebRequest {
  readonly url: string;
  readonly method: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body?: string;
}
export interface WebAnswer {
  readonly status: number;
  readonly mime: string;
  readonly bytes: Uint8Array;
}

/** What shortcuts do beyond themselves. What is left out this computer cannot do. */
export interface ShortcutsHost {
  readonly locale: () => TimeLocale;
  /** The shell carries it out: only it knows the windows, the sound and the light. */
  readonly order: (order: Order) => Promise<string>;
  readonly ask: (question: SystemPromptOptions, signal: AbortSignal) => Promise<SystemPromptResult>;
  readonly clipboard: {
    readonly read: () => Promise<string | null>;
    readonly write: (text: string) => void | Promise<void>;
  };
  readonly files: {
    readonly read: (path: string) => Promise<Uint8Array>;
    /** Writes it under this path, which starts with `~` for the folder of the person. */
    readonly write: (path: string, bytes: Uint8Array) => Promise<string>;
    readonly pick: (many: boolean) => Promise<readonly string[]>;
    /** Asks where to; null when the person changed their mind. */
    readonly save: (name: string, bytes: Uint8Array) => Promise<string | null>;
  };
  readonly speak?: (text: string, language: string, signal: AbortSignal) => Promise<void>;
  readonly web: (request: WebRequest, signal: AbortSignal) => Promise<WebAnswer>;
  /** Runs JavaScript away from everything else. It gets and gives texts of JSON. */
  readonly javascript?: (code: string, input: string, signal: AbortSignal) => Promise<string>;
  readonly command?: (line: string, input: string, signal: AbortSignal) => Promise<string>;
  readonly openLink: (url: string) => void;
  readonly quote?: (symbol: string, signal: AbortSignal) => Promise<Price | null>;
  readonly print?: (file: Doc) => Promise<void>;
  /** The key of the Haus hub, among the secrets of the system. */
  readonly key: {
    readonly read: () => Promise<string | null>;
    readonly keep: (key: string | null) => Promise<void>;
  };
  readonly apps: () => readonly Choice[];
  readonly networks: () => readonly Choice[];
  readonly devices: () => readonly Choice[];
  readonly sounds: () => readonly Choice[];
}
