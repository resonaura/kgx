/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, pct, px, SolidMaterial } from '@kgx/ir';
import { assignRef, readScrollTop } from '@kgx/host';
import { useAdaptive } from '../../../adaptive/context.js';
import { Box, ScrollView } from '../../elements.js';
import {
  FLOATING_TAB_BAR_HEIGHT_PX,
  FloatingTabBar,
  floatingTabBarMargin,
  type FloatingTabBarProps,
} from './bar.js';
import { EXPANDED, minimizeOnScroll } from './minimize.js';

interface TabShellContextValue {
  /** Free space a page needs at its end to scroll clear of the bar. */
  readonly insetPx: number;
  readonly onScroll: (scrollTop: number) => void;
}

const TabShellContext = React.createContext<TabShellContextValue | null>(null);

export interface TabShellProps<T extends string = string> extends Omit<
  FloatingTabBarProps<T>,
  'minimized' | 'defaultValue'
> {
  /** Keeps the bar at full size while the page scrolls. */
  readonly minimizeOnScroll?: boolean;
  readonly children?: React.ReactNode;
}

function TabShellRoot<T extends string = string>({
  minimizeOnScroll: minimizes = true,
  children,
  ...bar
}: TabShellProps<T>): React.ReactElement {
  const safeBottom = useAdaptive((environment) => environment.safeArea.bottom);
  // Over a keyboard the bar would cover the field that is being typed in.
  const typing = useAdaptive((environment) => environment.keyboard > 0);
  const scroll = React.useRef(EXPANDED);
  const [minimized, setMinimized] = React.useState(false);
  const { value, nested } = bar;
  const place = nested ? `${nested['aria-label']}/${nested.value}` : value;
  React.useEffect(() => {
    scroll.current = EXPANDED;
    setMinimized(false);
  }, [place]);
  const insetPx = typing ? 0 : FLOATING_TAB_BAR_HEIGHT_PX + floatingTabBarMargin(safeBottom) + 16;
  const context = React.useMemo<TabShellContextValue>(
    () => ({
      insetPx,
      onScroll: (scrollTop) => {
        if (!minimizes) return;
        scroll.current = minimizeOnScroll(scroll.current, scrollTop);
        setMinimized(scroll.current.minimized);
      },
    }),
    [insetPx, minimizes],
  );
  return (
    <TabShellContext.Provider value={context}>
      <Box
        dataKind="tab-shell"
        style={{
          layout: {
            position: 'relative',
            width: pct(100),
            height: pct(100),
            overflow: 'hidden',
          },
          material: new SolidMaterial(colorToken('canvas')),
        }}
      >
        <Box
          semantic="main"
          backdropSource
          style={{ layout: { width: pct(100), height: pct(100) } }}
        >
          {children}
        </Box>
        {!typing && <FloatingTabBar<T> {...bar} minimized={minimized} />}
      </Box>
    </TabShellContext.Provider>
  );
}

/**
 * The scrolling page of a `TabShell`: it runs under the bar, ends clear of it, and tells the bar
 * which way it moves. Outside a shell it is a plain `ScrollView`, so one page serves both layouts.
 */
export function TabShellPage({
  children,
  onScroll,
  edges,
  scrollRef,
  ...rest
}: React.ComponentProps<typeof ScrollView>): React.ReactElement {
  const shell = React.useContext(TabShellContext);
  const page = React.useRef<unknown>(null);
  const attach = React.useCallback(
    (element: unknown) => {
      page.current = element;
      assignRef(scrollRef as React.Ref<unknown> | undefined, element);
    },
    [scrollRef],
  );
  return (
    <ScrollView
      {...rest}
      scrollRef={attach}
      edges={shell ? edges?.filter((edge) => edge !== 'bottom') : edges}
      onScroll={() => {
        shell?.onScroll(readScrollTop(page.current));
        onScroll?.();
      }}
    >
      {children}
      {shell && <Box ariaHidden style={{ layout: { height: px(shell.insetPx), flexShrink: 0 } }} />}
    </ScrollView>
  );
}

export const TabShell = Object.assign(TabShellRoot, { Page: TabShellPage });
