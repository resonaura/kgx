/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, TV_SAFE_PART } from '@kgx/ir';
import { useAdaptive } from '../../adaptive/context.js';
import { useKgxUi } from '../context.js';
import { Box } from '../elements.js';
import { RemoteItem, useViewingUnit } from './item.js';
import { RemoteScope, type RemoteFocus } from './scope.js';
import { RemoteText } from './text.js';

export interface RemoteTab<T extends string = string> {
  readonly value: T;
  readonly label: string;
}

export interface RemoteShellProps<T extends string = string> {
  readonly id?: string;
  readonly tabs: readonly RemoteTab<T>[];
  readonly value: T;
  readonly onChange: (value: T) => void;
  readonly tabsLabel: string;
  /** Back was pressed on the page. Says whether it led somewhere, or else the tabs have the focus. */
  readonly onBack?: () => boolean;
  /** Beside the tabs: the name of the home, whether it is reachable. */
  readonly status?: React.ReactNode;
  /** Lies over everything, with a `RemotePanel` in it. */
  readonly overlay?: React.ReactNode;
  readonly children: React.ReactNode;
}

/** How long the focus rests on a tab before its page comes, so that passing by loads nothing. */
const SETTLE_MS = 160;

/**
 * An app on a TV: tabs at the top and one page under them, clear of the edges that a TV may cut
 * off. Back leads from the page to its tab, and from there out of the app.
 */
export function RemoteShell<T extends string = string>({
  id,
  tabs,
  value,
  onChange,
  tabsLabel,
  onBack,
  status,
  overlay,
  children,
}: RemoteShellProps<T>): React.ReactElement {
  const { host } = useKgxUi();
  const unit = useViewingUnit();
  const { width, height } = useAdaptive(
    (environment) => environment.window,
    (a, b) => a.width === b.width && a.height === b.height,
  );
  const [side, top] = [Math.round(width * TV_SAFE_PART), Math.round(height * TV_SAFE_PART)];
  const bar = React.useRef<RemoteFocus | null>(null);
  const page = React.useRef<RemoteFocus | null>(null);
  const [inPage, setInPage] = React.useState(true);

  const pending = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  React.useEffect(() => () => clearTimeout(pending.current), []);
  const settle = (next: T, now = false) => {
    clearTimeout(pending.current);
    if (next === value) return;
    if (now) onChange(next);
    else pending.current = setTimeout(() => onChange(next), SETTLE_MS);
  };

  const back = React.useRef(onBack);
  back.current = onBack;
  // Out of the tabs the system takes Back, and leaves the app.
  React.useEffect(() => {
    if (!inPage) return undefined;
    return host.subscribeEscape?.(() => {
      if (!back.current?.()) bar.current?.restore();
    });
  }, [host, inPage]);
  const covered = overlay !== undefined && overlay !== null && overlay !== false;
  const begins = React.useRef(!covered);
  React.useEffect(() => {
    if (begins.current) page.current?.restore();
  }, []);
  const where = React.useRef(inPage);
  where.current = inPage;
  React.useEffect(() => {
    if (!covered) return undefined;
    // The panel is gone, and the focus is where it was before it came.
    return () => void (where.current ? page : bar).current?.restore();
  }, [covered]);
  return (
    <Box
      id={id}
      dataKind="remote-shell"
      style={{
        layout: {
          position: 'relative',
          display: 'flex',
          direction: 'column',
          width: px(width),
          height: px(height),
          overflow: 'hidden',
        },
        material: new SolidMaterial(colorToken('canvas')),
      }}
    >
      <Box
        ariaHidden={covered || undefined}
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            justifyContent: 'between',
            gap: px(20 * unit),
            flexShrink: 0,
            padding: insets(top, side, 10 * unit, side),
          },
        }}
      >
        <RemoteScope
          scopeRef={bar}
          ariaLabel={tabsLabel}
          onFocusWithin={() => setInPage(false)}
          onLeave={(direction) => direction === 'down' && (page.current?.restore() ?? false)}
          style={{
            layout: {
              display: 'flex',
              direction: 'row',
              gap: px(4 * unit),
              padding: insets(4 * unit),
              flexShrink: 0,
            },
            corners: corners(21 * unit, 'round'),
            material: new SolidMaterial(colorToken('controlFill')),
          }}
        >
          {tabs.map((tab) => {
            const selected = tab.value === value;
            return (
              <RemoteItem
                key={tab.value}
                id={id && `${id}-tab-${tab.value}`}
                role="tab"
                ariaLabel={tab.label}
                ariaSelected={selected}
                preferred={selected}
                lifts={false}
                radius={17}
                onFocus={() => settle(tab.value)}
                onPress={() => settle(tab.value, true)}
                style={{
                  layout: {
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    height: px(34 * unit),
                    padding: insets(0, 16 * unit),
                  },
                  corners: corners(17 * unit, 'round'),
                  ...(selected ? { material: new SolidMaterial(colorToken('segmentThumb')) } : {}),
                }}
              >
                <RemoteText
                  size={14}
                  weight={600}
                  color={colorToken(selected ? 'textPrimary' : 'textSecondary')}
                >
                  {tab.label}
                </RemoteText>
              </RemoteItem>
            );
          })}
        </RemoteScope>
        {status}
      </Box>
      <RemoteScope
        scopeRef={page}
        ariaHidden={covered}
        onFocusWithin={() => setInPage(true)}
        onLeave={(direction) => direction === 'up' && (bar.current?.restore() ?? false)}
        style={{
          layout: {
            display: 'flex',
            direction: 'column',
            gap: px(16 * unit),
            flexGrow: 1,
            minHeight: px(0),
            width: pct(100),
            overflowY: 'auto',
            scrollbarVisibility: 'hidden',
            padding: insets(12 * unit, side, top, side),
          },
        }}
      >
        {children}
      </RemoteScope>
      {overlay}
    </Box>
  );
}
