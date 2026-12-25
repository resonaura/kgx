/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, type ColorValue } from '@kgx/ir';
import { resolveWindowColors, useKgxUi } from '@kgx/ui';
import type { NotesSession, View } from '../session.js';
import type { Library } from '../library/types.js';

export { column, HEADER, MenuTool, Tool, Tools, type ToolProps } from '../../tools.js';

export const useView = (session: NotesSession): View =>
  React.useSyncExternalStore(session.view.subscribe, session.view.state, session.view.state);
export const useLibrary = ({ store }: NotesSession): Library =>
  React.useSyncExternalStore(store.subscribe, store.state, store.state);

export interface Picked {
  readonly fill: ColorValue;
  readonly text: ColorValue;
  readonly dim: ColorValue;
}

/** What is chosen has the accent while the keyboard is there, and is gray otherwise. */
export function usePicked(here: boolean): Picked {
  const { theme } = useKgxUi();
  if (!here) {
    return {
      fill: colorToken('textPrimary', theme.mode === 'dark' ? 0.16 : 0.1),
      text: colorToken('textPrimary'),
      dim: colorToken('textSecondary'),
    };
  }
  return {
    fill: resolveWindowColors(theme).selection,
    text: colorToken('accentForeground'),
    dim: colorToken('accentForeground', 0.78),
  };
}
