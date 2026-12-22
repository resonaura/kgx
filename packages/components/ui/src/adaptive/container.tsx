/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  containAdaptiveEnvironment,
  DEFAULT_BREAKPOINTS,
  pct,
  px,
  type AdaptiveEnvironment,
  type AdaptiveExtent,
  type UiStyleSpec,
} from '@kgx/ir';
import type { HostBounds } from '@kgx/host';
import { composeStyles } from '../styles/sheet.js';
import { useKgxUi } from '../primitives/context.js';
import { KgxUiContext } from '../primitives/provider/context.js';
import { Box } from '../primitives/elements.js';
import {
  AdaptiveContext,
  useAdaptive,
  useAdaptiveStore,
  useIsomorphicLayoutEffect,
} from './context.js';
import { AdaptiveStore } from './store.js';

/** Where the nearest container's top left corner is in the window. */
const OriginContext = React.createContext<{ current: { x: number; y: number } }>({
  current: { x: 0, y: 0 },
});

function hasRegions({ safeArea, keyboard, fold }: AdaptiveEnvironment): boolean {
  return (
    fold !== undefined ||
    keyboard > 0 ||
    safeArea.top + safeArea.right + safeArea.bottom + safeArea.left > 0
  );
}

export interface AdaptiveContainerProps {
  readonly id?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  /** A known size, for previews and hosts that cannot measure. */
  readonly extent?: AdaptiveExtent;
  readonly children?: React.ReactNode;
}

/**
 * Measures the room its children have and makes everything adaptive inside answer to it: hooks,
 * policies, and `sm`…`2xl` values in styles.
 *
 * The container takes its width from its parent and never from its children. Content that reacts
 * to the width therefore cannot change it, which rules out a resize loop. Children stay mounted
 * at every size, so drafts, focus and scroll positions survive a rotation or a split.
 */
export function AdaptiveContainer({
  id,
  className,
  style,
  extent,
  children,
}: AdaptiveContainerProps): React.ReactElement {
  const parent = useAdaptiveStore();
  const parentOrigin = React.useContext(OriginContext);
  const origin = React.useRef({ x: 0, y: 0 });
  const size = React.useRef<AdaptiveExtent | null>(null);
  // Hosts find positions by polling. Only a window with something at its edges or across it
  // makes a position matter, so most containers never ask for one.
  const placed = React.useSyncExternalStore(
    parent.subscribe,
    () => hasRegions(parent.get()),
    () => hasRegions(parent.get()),
  );
  const position = React.useRef<{ readonly x: number; readonly y: number } | null>(null);
  const [store] = React.useState(
    () =>
      new AdaptiveStore(extent ? containAdaptiveEnvironment(parent.get(), extent) : parent.get()),
  );
  const sync = React.useCallback(() => {
    const room = extent ?? size.current;
    const bounds = room && placed && position.current ? { ...room, ...position.current } : room;
    store.set(bounds ? containAdaptiveEnvironment(parent.get(), bounds) : parent.get());
  }, [extent, parent, placed, store]);

  useIsomorphicLayoutEffect(sync, [sync]);
  React.useEffect(() => parent.subscribe(sync), [parent, sync]);

  const resize = React.useCallback(
    (next: AdaptiveExtent) => {
      size.current = { width: next.width, height: next.height };
      sync();
    },
    [sync],
  );
  const place = React.useCallback(
    (bounds: HostBounds) => {
      origin.current = { x: bounds.x, y: bounds.y };
      position.current = {
        x: bounds.x - parentOrigin.current.x,
        y: bounds.y - parentOrigin.current.y,
      };
      resize(bounds);
    },
    [parentOrigin, resize],
  );

  return (
    <OriginContext.Provider value={origin}>
      <AdaptiveContext.Provider value={store}>
        <Box
          id={id}
          className={className}
          onBoundsChange={extent || !placed ? undefined : place}
          onLayout={extent ? undefined : resize}
          style={composeStyles(
            {
              layout: {
                display: 'flex',
                direction: 'column',
                width: extent ? px(extent.width) : pct(100),
                ...(extent ? { height: px(extent.height) } : {}),
                minWidth: px(0),
              },
            },
            style,
          )}
        >
          <ResponsiveStyles>{children}</ResponsiveStyles>
        </Box>
      </AdaptiveContext.Provider>
    </OriginContext.Provider>
  );
}

/** Points responsive style values at the container. Changes only when it crosses a breakpoint. */
function ResponsiveStyles({ children }: { readonly children?: React.ReactNode }) {
  const context = useKgxUi();
  const width = useAdaptive((environment) => DEFAULT_BREAKPOINTS[environment.breakpoint]);
  const value = React.useMemo(() => ({ ...context, responsiveWidth: width }), [context, width]);
  return <KgxUiContext.Provider value={value}>{children}</KgxUiContext.Provider>;
}
