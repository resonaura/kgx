/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostKeyEvent } from '@kgx/host';
import { colorToken, insets, pct, px } from '@kgx/ir';
import {
  addSpace,
  enterSplit,
  focusWindow,
  frontApp,
  moveToSpace,
  rowOf,
  spaceById,
  spaceOn,
  spacesOf,
  spreadWindows,
  windowsOf,
  windowsOn,
  type DesktopState,
  type ModelWindow,
  type Point,
  type Rect,
  type Screen,
  type Spread,
} from '@kgx/spaces';
import { focusNode } from '@kgx/shell';
import { Box, Glass, KgxIcon, Text } from '@kgx/ui';
import type { View } from '../core/shell.js';
import { useApps, useShell, useShellState } from './context.js';
import { Shield } from './shield.js';
import { SpaceStrip, STRIP, thumbsOf } from './strip.js';
import { useTranslation } from '../locale/i18n.js';

/** What the row of desktops looks like, and what the person has typed to find a window. */
export interface OverviewState {
  readonly open: boolean;
  readonly query: string;
  readonly chosen: number | null;
  /** Where a window in the hand would go. */
  readonly target: string | null;
}

export const OVERVIEW: OverviewState = { open: false, query: '', chosen: null, target: null };
/** The place for a new desktop at the end of the row. */
const NEW = 'new';

/** The windows that a view of all windows has on a screen. */
export function overviewWindows(
  desktop: DesktopState,
  screen: Screen,
  view: View,
  query: string,
  nameOf: (app: string) => string,
): readonly ModelWindow[] {
  const row = rowOf(desktop, screen.id);
  const front = frontApp(desktop);
  const all =
    view === 'app-windows'
      ? spacesOf(desktop, row)
          .flatMap(({ id }) => windowsOf(desktop, id))
          .filter(({ app }) => app === front)
      : windowsOn(desktop, screen.id);
  const words = query.trim().toLowerCase();
  if (words === '') return all;
  return all.filter(({ title, app }) => `${title} ${nameOf(app)}`.toLowerCase().includes(words));
}

export function overviewSpread(
  windows: readonly ModelWindow[],
  screen: Screen,
  view: View,
  open: boolean,
): readonly Spread[] {
  const { width, height } = screen.frame;
  const strip = view === 'overview' ? (open ? STRIP.open : STRIP.closed) : 40;
  const top = strip + 28;
  const { left, right } = screen.insets;
  const area: Rect = {
    x: 48 + left,
    y: top,
    width: Math.max(1, width - 96 - left - right),
    height: Math.max(1, height - top - Math.max(48, screen.insets.bottom + 24)),
  };
  return spreadWindows(windows, area);
}

const middle = ({ rect }: Spread): Point => ({
  x: rect.x + rect.width / 2,
  y: rect.y + rect.height / 2,
});

/** The nearest window on a side of the chosen one. */
export function stepChosen(
  spreads: readonly Spread[],
  chosen: number | null,
  key: string,
): number | null {
  const from = spreads.find(({ id }) => id === chosen);
  if (!from) return spreads[0]?.id ?? null;
  const at = middle(from);
  let best: Spread | null = null;
  let least = Infinity;
  for (const other of spreads) {
    if (other === from) continue;
    const to = middle(other);
    const [x, y] = [to.x - at.x, to.y - at.y];
    const lying = key === 'ArrowLeft' || key === 'ArrowRight';
    const ahead = (lying ? x : y) * (key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 1);
    const far = ahead + Math.abs(lying ? y : x) * 2;
    if (ahead > 1 && far < least) [best, least] = [other, far];
  }
  return best?.id ?? from.id;
}

const inside = ({ x, y }: Point, rect: Rect): boolean =>
  x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height;

function Query({ text }: { readonly text: string }) {
  return (
    <Box
      role="status"
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px(0), bottom: px(24) },
          width: pct(100),
          display: 'flex',
          direction: 'row',
          justifyContent: 'center',
        },
        pointerEvents: 'none',
      }}
    >
      <Glass
        paddingPx={0}
        radiusPx={20}
        style={{
          layout: {
            direction: 'row',
            alignItems: 'center',
            gap: px(8),
            height: px(40),
            padding: insets(0, 16),
          },
        }}
      >
        <KgxIcon name="search" size={16} color={colorToken('textSecondary')} />
        <Text tone="primary" size={15}>
          {text}
        </Text>
      </Glass>
    </Box>
  );
}

/** What lies over the spread windows of a screen: their names, the desktops and the search. */
export function Overview({
  screen,
  windows,
  spreads,
  state,
  first,
  onChange,
}: {
  readonly screen: Screen;
  readonly windows: readonly ModelWindow[];
  readonly spreads: readonly Spread[];
  readonly state: OverviewState;
  /** This screen has the keyboard. */
  readonly first: boolean;
  readonly onChange: (change: Partial<OverviewState>) => void;
}): React.ReactElement {
  const t = useTranslation();
  const shell = useShell();
  const { desktop, view } = useShellState();
  const apps = useApps();
  const root = React.useRef<unknown>(null);
  React.useEffect(() => {
    if (first) focusNode(root.current);
  }, [first]);

  const pick = (id: number): void => {
    shell.set({ view: 'desk' });
    shell.act((next) => focusWindow(next, id));
  };
  /** The desktop under a point of this screen, on any of the screens. */
  const under = (point: Point): { screen: Screen; space: string } | null => {
    const at = { x: point.x + screen.frame.x, y: point.y + screen.frame.y };
    const over = desktop.screens.find(({ frame }) => inside(at, frame));
    if (!over) return null;
    const own = { x: at.x - over.frame.x, y: at.y - over.frame.y };
    const thumbs = thumbsOf(spacesOf(desktop, rowOf(desktop, over.id)), over);
    if (view === 'overview' && own.y < STRIP.open) {
      const space = thumbs.find(({ rect }) => inside(own, rect))?.id;
      const last = thumbs.at(-1)?.rect;
      if (space !== undefined) return { screen: over, space };
      return last && own.x > last.x + last.width ? { screen: over, space: NEW } : null;
    }
    const space = spaceOn(desktop, over.id)?.id;
    return over.id === screen.id || space === undefined ? null : { screen: over, space };
  };
  const drop = (id: number, point: Point | null): void => {
    const to = point && under(point);
    onChange({ target: null });
    if (!to) return;
    shell.act((before) => {
      if (to.space === NEW) {
        const row = rowOf(before, to.screen.id);
        const next = addSpace(before, row);
        const made = spacesOf(next, row).at(-1)?.id;
        return made === undefined || next === before ? before : moveToSpace(next, id, made);
      }
      const space = spaceById(before, to.space);
      const [other] = windowsOf(before, to.space);
      if (space?.kind === 'full') {
        return other && other.id !== id ? enterSplit(before, id, other.id, 'right') : before;
      }
      return moveToSpace(before, id, to.space);
    });
  };

  const keys = (event: HostKeyEvent): void => {
    const { key } = event;
    if (key === 'Escape') {
      if (state.query === '') shell.set({ view: 'desk' });
      else onChange({ query: '' });
    } else if (key.startsWith('Arrow') && !event.ctrlKey && !event.metaKey) {
      onChange({ chosen: stepChosen(spreads, state.chosen, key) });
    } else if (key === 'Enter') {
      const id = state.chosen ?? spreads[0]?.id;
      if (id !== undefined) pick(id);
    } else if (key === 'Backspace') onChange({ query: state.query.slice(0, -1), chosen: null });
    else if (key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      onChange({ query: state.query + key, chosen: null });
    } else return;
    event.preventDefault();
    event.stopPropagation();
  };

  return (
    <Box
      boxRef={root}
      role="dialog"
      ariaLabel={view === 'overview' ? t('All Windows') : t('Windows of the Application')}
      dataKind="overview"
      tabIndex={-1}
      onKeyDown={keys}
      style={{ layout: { position: 'absolute', inset: insets(0) }, states: { focus: {} } }}
    >
      <Box
        ariaHidden
        onPress={() => shell.set({ view: 'desk' })}
        style={{ layout: { position: 'absolute', inset: insets(0) }, cursor: 'default' }}
      />
      {spreads.map((spread) => {
        const window = windows.find(({ id }) => id === spread.id);
        return window ? (
          <Shield
            key={spread.id}
            window={window}
            spread={spread}
            app={apps.of(window.app)}
            chosen={state.chosen === spread.id}
            onNear={() => onChange({ chosen: spread.id })}
            onPick={() => pick(spread.id)}
            onClose={() => shell.ports.windows.close(spread.id)}
            onCarry={(at) => onChange({ open: true, target: under(at)?.space ?? null })}
            onDrop={(at) => drop(spread.id, at)}
          />
        ) : null;
      })}
      {view === 'overview' && (
        <SpaceStrip
          screen={screen}
          open={state.open}
          target={state.target}
          onOpen={() => onChange({ open: true })}
        />
      )}
      {state.query !== '' && <Query text={state.query} />}
    </Box>
  );
}
