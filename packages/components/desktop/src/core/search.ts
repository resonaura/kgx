/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { SemanticIconName } from '@kgx/ui';

export interface SearchAction {
  readonly id: string;
  readonly label: string;
  readonly destructive?: boolean;
  /** The search stays open after it, and asks anew. */
  readonly stays?: boolean;
  readonly run: () => void | Promise<void>;
}

/** What is shown beside the list of what is chosen. */
export interface SearchPreview {
  readonly title: string;
  readonly detail?: string;
  /** An answer that is read from afar. */
  readonly large?: string;
  readonly text?: string;
  /** Parts of the text to mark. */
  readonly marks?: readonly string[];
  readonly rows?: readonly (readonly [name: string, value: string])[];
  /** A colour as `#rrggbb`. */
  readonly color?: string;
  readonly image?: string;
}

/** The icon of a program, one of the pack, or a character or colour that stands for itself. */
export type SearchIcon =
  | { readonly app: string }
  | { readonly name: SemanticIconName }
  | { readonly glyph: string }
  | { readonly color: string };

export interface SearchHit {
  /** The same for the same thing in every search. */
  readonly id: string;
  readonly group: string;
  readonly title: string;
  readonly detail?: string;
  readonly icon: SearchIcon;
  /** The first one is what Enter does. */
  readonly actions: readonly [SearchAction, ...SearchAction[]];
  /** One that has to be fetched may tell what it has so far. */
  readonly preview?:
    | SearchPreview
    | ((
        signal: AbortSignal,
        tell: (preview: SearchPreview) => void,
      ) => Promise<SearchPreview | null>);
}

/** Finds what a person means. The best comes first, and those of one group are together. */
export interface SearchPort {
  /** Tells what it has each time there is more. It ends when all have answered or are not wanted. */
  readonly find: (
    query: string,
    signal: AbortSignal,
    tell: (hits: readonly SearchHit[]) => void,
  ) => Promise<void>;
  /** The person took it for this query, which counts the next time. */
  readonly chose: (query: string, hit: SearchHit) => void;
}
