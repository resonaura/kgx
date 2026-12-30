/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
import * as React from 'react';
import type { HostBounds } from '@kgx/host';
import { useAgendaContext } from './types.js';

/**
 * Tells where the selected event lies, and that it lies nowhere once it is let go of or out of
 * sight. Only the selected one is measured.
 */
export function useSelectedBounds(isSelected: boolean): ((bounds: HostBounds) => void) | undefined {
  const tell = useAgendaContext()?.onSelectedBoundsChange;
  React.useLayoutEffect(
    () => (isSelected && tell ? () => tell(null) : undefined),
    [isSelected, tell],
  );
  return isSelected ? tell : undefined;
}
