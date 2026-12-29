/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { CalendarEvent, Reminder } from '@kgx/desktop/data';
import type { SearchPreview, Timers } from '@kgx/desktop';

export interface FoundNote {
  readonly id: string;
  readonly title: string;
  readonly excerpt: string;
  readonly edited: number;
  /** Only the title of a locked note is known. */
  readonly locked: boolean;
}

export interface FoundFile {
  readonly path: string;
  readonly name: string;
  readonly kind: 'folder' | 'file';
  readonly size?: number;
  readonly modified?: number;
  /** The words around what was found, where it is in the text and not in the name. */
  readonly excerpt?: string;
  readonly tags?: readonly string[];
}

/** What of the system the search needs beside the shell. What is left out is not searched. */
export interface SearchHost {
  readonly copy: (text: string) => void;
  readonly openLink: (url: string) => void;
  /** Opens files or links in a program. */
  readonly open: (app: string, what: readonly string[]) => void;
  /** The name that a program of the family has here: `notes`. */
  readonly appOf: (program: string) => string;
  readonly notes?: (query: string, most: number) => Promise<readonly FoundNote[]>;
  /** The text of a note, for its preview and for a question about it; null of a locked one. */
  readonly noteText?: (id: string) => Promise<string | null>;
  readonly events?: () => Promise<readonly CalendarEvent[]>;
  readonly reminders?: () => Promise<readonly Reminder[]>;
  readonly files?: {
    readonly search: (
      query: string,
      most: number,
      signal: AbortSignal,
    ) => Promise<readonly FoundFile[]>;
    readonly open: (path: string) => void | Promise<void>;
    /** Shows it in the folder that it is in. */
    readonly reveal: (path: string) => void;
    readonly trash?: (path: string) => Promise<void>;
    readonly preview?: (file: FoundFile, signal: AbortSignal) => Promise<Partial<SearchPreview>>;
  };
  readonly emptyTrash?: () => Promise<void>;
  /** Puts a picture of the screen among the pictures of the person. */
  readonly screenshot?: () => Promise<void>;
  /** Where the files of a program are, for `Show in Files`. */
  readonly pathOf?: (app: string) => string | undefined;
  readonly timers?: Timers;
  /** What one of each currency costs, with one of them as 1. It asks the network. */
  readonly rates?: ((signal: AbortSignal) => Promise<Rates>) | undefined;
  /** Nothing while it is switched off. */
  readonly assistant?: () => AssistantSetup | undefined;
  readonly now?: () => number;
  readonly zone?: string;
}

/** What the person has set up to answer questions. */
export interface AssistantSetup {
  readonly address: string;
  readonly model: string;
  readonly key: () => Promise<string | null>;
  /** The person lets notes go to this very address. */
  readonly notes: boolean;
}

export interface Rates {
  readonly at: number;
  readonly of: Readonly<Record<string, number>>;
  readonly source?: string;
}
