/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { DEFAULT_BREAKPOINTS } from '@kgx/ir';
import type { PortalPort } from '@kgx/host';
import { KgxUiContext } from '../primitives/provider/context.js';
import { AdaptiveContext, useAdaptive, useAdaptiveStore, WindowContext } from './context.js';

/** Where the nearest container's top left corner is in the window. */
export const OriginContext = React.createContext<{ current: { x: number; y: number } }>({
  current: { x: 0, y: 0 },
});

/** Points responsive style values at the container. Changes only when it crosses a breakpoint. */
export function ResponsiveStyles({ children }: { readonly children?: React.ReactNode }) {
  const context = React.useContext(KgxUiContext);
  const width = useAdaptive((environment) => DEFAULT_BREAKPOINTS[environment.breakpoint]);
  const value = React.useMemo(
    () => context && { ...context, responsiveWidth: width },
    [context, width],
  );
  return <KgxUiContext.Provider value={value}>{children}</KgxUiContext.Provider>;
}

/**
 * What is drawn over the whole window from somewhere inside of it. Everything in here has the room,
 * the edges and the breakpoints of the window again.
 */
function WholeWindow({ children }: { readonly children?: React.ReactNode }) {
  const near = useAdaptiveStore();
  const store = React.useContext(WindowContext) ?? near;
  const origin = React.useRef({ x: 0, y: 0 });
  if (store === near) return <>{children}</>;
  return (
    <OriginContext.Provider value={origin}>
      <AdaptiveContext.Provider value={store}>
        <ResponsiveStyles>{children}</ResponsiveStyles>
      </AdaptiveContext.Provider>
    </OriginContext.Provider>
  );
}

/** A portal whose content forgets how much room there was where it was opened. */
export const overWindow = (portal: PortalPort | undefined): PortalPort | undefined =>
  portal && ((node, options) => portal(<WholeWindow>{node}</WholeWindow>, options));
