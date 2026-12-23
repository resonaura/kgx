/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  AdaptiveContext,
  useAdaptiveStore,
  useIsomorphicLayoutEffect,
  WindowContext,
} from './context.js';
import { AdaptiveStore, rootEnvironment, type AdaptiveFacts } from './store.js';
import { OriginContext, ResponsiveStyles } from './window.js';

export interface AdaptiveScopeProps {
  /** What is different in here. Keep the object while nothing in it changes. */
  readonly facts: AdaptiveFacts;
  readonly children?: React.ReactNode;
}

/**
 * A window inside of the window, for previews, tests and pictures of an app in an app. What is in
 * here lays itself out for the window, the edges, the input and the device of `facts`, and for the
 * surrounding ones where `facts` says nothing. It draws nothing itself.
 */
export function AdaptiveScope({ facts, children }: AdaptiveScopeProps): React.ReactElement {
  const parent = useAdaptiveStore();
  const [store] = React.useState(() => new AdaptiveStore(rootEnvironment(parent.get(), facts)));
  const origin = React.useRef({ x: 0, y: 0 });
  const sync = React.useCallback(
    () => store.set(rootEnvironment(parent.get(), facts)),
    [facts, parent, store],
  );
  useIsomorphicLayoutEffect(sync, [sync]);
  React.useEffect(() => parent.subscribe(sync), [parent, sync]);
  return (
    <OriginContext.Provider value={origin}>
      <WindowContext.Provider value={store}>
        <AdaptiveContext.Provider value={store}>
          <ResponsiveStyles>{children}</ResponsiveStyles>
        </AdaptiveContext.Provider>
      </WindowContext.Provider>
    </OriginContext.Provider>
  );
}
