/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { useKgxUi } from '@kgx/ui';
import type { OpticState } from '../../../core/optics/port.js';
import { duoOf } from '../model/palette.js';
import type { Duo } from '../model/filters.js';
import type { Kept } from '../model/keep.js';
import type { ReaderState } from '../reader.js';
import type { MagnifierSession, MagnifierView } from '../session.js';

export const useKept = ({ look }: MagnifierSession): Kept =>
  React.useSyncExternalStore(look.subscribe, look.state, look.state);
export const useView = ({ view }: MagnifierSession): MagnifierView =>
  React.useSyncExternalStore(view.subscribe, view.state, view.state);
export const useOptics = ({ optics }: MagnifierSession): OpticState =>
  React.useSyncExternalStore(optics.subscribe, optics.state, optics.state);
export const useReader = ({ reader }: MagnifierSession): ReaderState =>
  React.useSyncExternalStore(reader.state.subscribe, reader.state.state, reader.state.state);

/** The two colours that stand for all others, if there are any. */
export function useDuo(session: MagnifierSession): Duo | null {
  const { theme } = useKgxUi();
  const { tint } = useKept(session).filters;
  return React.useMemo(() => duoOf(tint, theme), [tint, theme]);
}
