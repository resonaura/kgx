/* SPDX-License-Identifier: Apache-2.0. */

// What the adapters use of `@kgx/platform-desktop`'s global menu bar, described here as the
// other desktop services are, so the app passes the module in rather than importing it.

export type SystemMenuEntry =
  | {
      readonly type: 'item';
      readonly id: string;
      readonly label: string;
      readonly enabled?: boolean;
      /** One key combination in DBusMenu's terms, such as `['Control', 'Shift', 'n']`. */
      readonly shortcut?: readonly string[];
    }
  | { readonly type: 'separator' }
  | {
      readonly type: 'submenu';
      readonly label: string;
      readonly enabled?: boolean;
      readonly items: readonly SystemMenuEntry[];
    };

export interface SystemMenuBar {
  /** Whether a global menu bar holds the menu. */
  readonly shown: boolean;
  set(entries: readonly SystemMenuEntry[]): void;
  close(): Promise<void>;
}

export type OpenSystemMenuBar = (options: {
  readonly activate: (id: string) => void;
}) => Promise<SystemMenuBar>;
