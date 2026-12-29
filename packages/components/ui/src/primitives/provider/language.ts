/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';

/** Says one of the built-in English texts of a component, with `{name}` places filled. */
export type Say = (text: string, values?: Readonly<Record<string, string | number>>) => string;

/** The language that components speak where the application gives them no text of its own. */
export interface UiLanguage {
  /** For dates and numbers. The one of the machine where it is absent. */
  readonly locale?: string;
  readonly say: Say;
}

export const fillText: Say = (text, values = {}) =>
  text.replace(/\{(\w+)\}/g, (all, name: string) => String(values[name] ?? all));

export const ENGLISH: UiLanguage = { say: fillText };

const LanguageContext = React.createContext<UiLanguage>(ENGLISH);

/** Everything below speaks this language. Names of files, networks and people stay as they are. */
export const UiLanguageProvider = LanguageContext.Provider;
export const useUiLanguage = (): UiLanguage => React.useContext(LanguageContext);
export const useSay = (): Say => useUiLanguage().say;
