/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { corners, DEFAULT_BREAKPOINTS, insets, pct, px, type UiStyleSpec } from '@kgx/ir';
import { useWindowAdaptive } from '../../adaptive/context.js';
import { composeStyles } from '../../styles/sheet.js';

const GAP = 8;

export interface SheetFit {
  readonly backdrop: UiStyleSpec;
  readonly panel: UiStyleSpec;
}

/**
 * How a dialog sits in a phone-sized window under a finger: a sheet at the bottom, within reach,
 * inset from the edges like the bars around it. Undefined where a dialog belongs in the middle.
 * It asks the window, not the container: a dialog opened from a narrow pane still has all of it.
 */
export function useSheetFit(enabled: boolean): SheetFit | undefined {
  const sheet = useWindowAdaptive(
    ({ window, input }) =>
      enabled && window.width < DEFAULT_BREAKPOINTS.sm && input.active === 'touch',
  );
  const top = useWindowAdaptive((environment) => environment.safeArea.top);
  const bottom = useWindowAdaptive((environment) => environment.safeArea.bottom);
  const keyboard = useWindowAdaptive((environment) => environment.keyboard);
  return React.useMemo(() => {
    if (!sheet) return undefined;
    return {
      backdrop: {
        layout: {
          direction: 'column',
          alignItems: 'stretch',
          justifyContent: 'end',
          padding: insets(top + 12, GAP, keyboard > 0 ? keyboard + GAP : GAP, GAP),
        },
      },
      panel: {
        layout: {
          width: pct(100),
          minWidth: px(0),
          maxWidth: pct(100),
          maxHeight: pct(100),
          // The home indicator lies over the padding, never over an action.
          padding: insets(20, 18, 18 + (keyboard > 0 ? 0 : Math.max(0, bottom - GAP)), 18),
        },
        corners: corners(30, 'superellipse', 1.4),
      },
    };
  }, [sheet, top, bottom, keyboard]);
}

/** The panel's style with the sheet's say last, except for a panel that has no padding of its own. */
export function fitSheetPanel(
  panel: UiStyleSpec,
  own: UiStyleSpec | undefined,
  fit: SheetFit | undefined,
): UiStyleSpec {
  if (!fit) return panel;
  const padding = own?.layout?.padding;
  return composeStyles(
    panel,
    fit.panel,
    padding === undefined ? undefined : { layout: { padding } },
  );
}
