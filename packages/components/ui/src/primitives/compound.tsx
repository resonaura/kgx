/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import * as React from 'react';
import type { UiStyleSpec } from '@kgx/ir';
import { Box, Stack } from './elements.js';
import { SegmentedControl } from './kit/segments.js';

interface TabsRegistration {
  readonly id: string;
  readonly label: React.ReactNode;
}

interface TabsCtx {
  readonly selectedKey: string;
  readonly onSelect: (key: string) => void;
}

const TabsContext = React.createContext<TabsCtx | null>(null);

function collectTabItems(children: React.ReactNode): readonly TabsRegistration[] {
  const collected: TabsRegistration[] = [];
  React.Children.forEach(children, (child) => {
    if (!React.isValidElement(child)) return;
    const props = child.props as { id?: unknown; children?: React.ReactNode };
    if (typeof props.id === 'string') {
      collected.push({ id: props.id, label: props.children });
    }
  });
  return collected;
}

function TabsRoot({
  selectedKey,
  defaultSelectedKey = '',
  className,
  style,
  onSelectionChange,
  children,
}: {
  readonly selectedKey?: string;
  readonly defaultSelectedKey?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly onSelectionChange?: (key: string) => void;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const [internal, setInternal] = React.useState(defaultSelectedKey);
  const current = selectedKey ?? internal;
  const onSelect = React.useCallback(
    (key: string) => {
      if (selectedKey === undefined) setInternal(key);
      onSelectionChange?.(key);
    },
    [selectedKey, onSelectionChange],
  );
  return (
    <TabsContext.Provider value={{ selectedKey: current, onSelect }}>
      <Stack className={['tabs', className].filter(Boolean).join(' ')} gapPx={12} style={style}>
        {children}
      </Stack>
    </TabsContext.Provider>
  );
}

function TabsListContainer({
  className,
  children,
}: {
  readonly className?: string;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Box className={['tabs__list-container', className].filter(Boolean).join(' ')}>{children}</Box>
  );
}

function TabsList({
  'aria-label': ariaLabel,
  className,
  children,
}: {
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const ctx = React.useContext(TabsContext);
  const items = collectTabItems(children);
  if (ctx && items.length > 0) {
    return (
      <SegmentedControl
        aria-label={ariaLabel}
        className={['tabs__list', className].filter(Boolean).join(' ')}
        value={ctx.selectedKey}
        items={items.map((item) => ({ value: item.id, label: item.label }))}
        onChange={ctx.onSelect}
      />
    );
  }
  return (
    <Box role="tablist" ariaLabel={ariaLabel} className={className}>
      {children}
    </Box>
  );
}

function TabsTab({
  id: _id,
  children,
}: {
  readonly id: string;
  readonly className?: string;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return <>{children}</>;
}

function TabsIndicator(): React.ReactElement | null {
  return null;
}

function TabsPanel({
  id,
  className,
  children,
}: {
  readonly id: string;
  readonly className?: string;
  readonly children?: React.ReactNode;
}): React.ReactElement | null {
  const ctx = React.useContext(TabsContext);
  if (ctx && ctx.selectedKey !== id) return null;
  return (
    <Box role="tabpanel" className={['tabs__panel', className].filter(Boolean).join(' ')}>
      {children}
    </Box>
  );
}

/**
 * Compound adapter-backed Tabs (`KgxTabsView.ListContainer`, `.List`, `.Tab`, `.Indicator`, `.Panel`)
 * — ZERO direct HTML tags.
 */
export const KgxTabsView = Object.assign(TabsRoot, {
  ListContainer: TabsListContainer,
  List: TabsList,
  Tab: TabsTab,
  Indicator: TabsIndicator,
  Panel: TabsPanel,
});

// Both public entry points share the same controlled values, track and compound parts.
export { Slider as KgxRangeSlider, type KgxRangeSliderProps } from './form/slider.js';
