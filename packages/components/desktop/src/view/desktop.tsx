/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, insets } from '@kgx/ir';
import { BAR, DOCK, focusNode } from '@kgx/shell';
import {
  EVERYWHERE,
  screenOf,
  spaceOn,
  windowsOn,
  type ModelWindow,
  type Screen,
  type Spread,
} from '@kgx/spaces';
import { Box, useKgxUi } from '@kgx/ui';
import type { DesktopPorts } from '../core/ports.js';
import { DesktopShell } from '../core/shell.js';
import { WISHES, type Wishes } from '../core/wishes.js';
import { Above } from './above.js';
import { Backstage } from './backstage.js';
import { ShellProvider, useApps, useShell, useShellState } from './context.js';
import { DOCK_MARGIN } from './dock.js';
import { Ground, Preview } from './ground.js';
import { OVERVIEW, overviewSpread, overviewWindows } from './overview.js';
import { AppQuestions, Question } from './question.js';
import { RESTING, Slides } from './slides.js';
import { Themed } from './themed.js';
import { useWallpaper } from './wallpaper.js';
import { DesktopWindow } from './window.js';

/** A screen as the system knows it. What the bar and the dock take of it is for the shell. */
export type ScreenLayout = Omit<Screen, 'insets'>;

function withInsets(screens: readonly ScreenLayout[], dock: Wishes['dock']): readonly Screen[] {
  const tray = (DOCK.height * dock.tile) / DOCK.tile + DOCK_MARGIN;
  return screens.map((screen, index) => ({
    ...screen,
    insets: {
      top: BAR.height,
      bottom: index === 0 && !dock.autoHide ? Math.round(tray) : 0,
      left: 0,
      right: 0,
    },
  }));
}

/** How long a minimised window is still drawn, on its way to the dock. */
const LEAVE_MS = 320;

/** The windows that have just been minimised or hidden. */
function useLeaving(windows: Readonly<Record<number, ModelWindow>>): ReadonlySet<number> {
  const [leaving, setLeaving] = React.useState<ReadonlySet<number>>(new Set());
  const [seen, setSeen] = React.useState(windows);
  if (seen !== windows) {
    setSeen(windows);
    const gone = Object.values(windows).filter(
      ({ id, minimized }) => minimized && seen[id]?.minimized === false,
    );
    if (gone.length > 0) setLeaving(new Set([...leaving, ...gone.map(({ id }) => id)]));
  }
  React.useEffect(() => {
    if (leaving.size === 0) return undefined;
    const timer = setTimeout(() => setLeaving(new Set()), LEAVE_MS);
    return () => clearTimeout(timer);
  }, [leaving]);
  return leaving;
}

function Surface({ slides }: { readonly slides: Slides }) {
  const shell = useShell();
  const { desktop, view, held } = useShellState();
  const { viewport, host, contentHost } = useKgxUi();
  React.useSyncExternalStore(slides.subscribe, slides.snapshot, slides.snapshot);
  React.useLayoutEffect(() => {
    slides.still = viewport.reducedMotion;
    slides.sync(desktop);
  });
  const [overview, setOverview] = React.useState(OVERVIEW);
  const [seen, setSeen] = React.useState(view);
  if (seen !== view) {
    setSeen(view);
    setOverview(OVERVIEW);
  }
  const root = React.useRef<unknown>(null);
  React.useEffect(() => {
    if (view === 'desk') focusNode(root.current);
  }, [view]);
  const leaving = useLeaving(desktop.windows);
  const apps = useApps();
  const { screens } = desktop;
  const spread = view === 'overview' || view === 'app-windows';

  const views = screens.map((screen) => {
    const windows = spread
      ? overviewWindows(desktop, screen, view, overview.query, (app) => apps.of(app).name)
      : [];
    return { screen, windows, spreads: overviewSpread(windows, screen, view, overview.open) };
  });

  // Every window once, over all screens, so that one in the hand goes from screen to screen.
  const shown = new Map<number, { window: ModelWindow; screen: Screen; spread?: Spread }>();
  for (const { screen, spreads } of views) {
    for (const id of slides.shown(desktop, screen.id)) {
      for (const window of windowsOn(desktop, screen.id, id)) {
        shown.set(window.id, { window, screen });
      }
    }
    for (const place of spreads) {
      const window = desktop.windows[place.id];
      if (window) shown.set(place.id, { window, screen, spread: place });
    }
  }
  for (const id of leaving) {
    const window = desktop.windows[id];
    if (window && !shown.has(id)) shown.set(id, { window, screen: screenOf(desktop, window) });
  }
  // A page keeps the elements where they are and stacks them by index; the engine paints in order.
  const stacked = desktop.order.flatMap((id) => shown.get(id) ?? []);
  const drawn =
    contentHost === host && host.target === 'react-dom'
      ? stacked.toSorted((a, b) => a.window.id - b.window.id)
      : stacked;
  const awayOf = (window: ModelWindow, screen: Screen, place: Spread | undefined) => {
    if (place) return undefined;
    if (window.minimized) return 'dock';
    if (spread || view === 'launchpad') return 'faded';
    if (!desktop.bare) return undefined;
    const middle = window.rect.x + window.rect.width / 2;
    return middle < screen.frame.x + screen.frame.width / 2 ? 'left' : 'right';
  };

  return (
    <Box
      boxRef={root}
      role="application"
      ariaLabel="Desktop"
      dataKind="desktop"
      dataAttrs={{ 'data-view': view }}
      tabIndex={-1}
      onWheelEvent={(event) => {
        const { screen } = shell.state().desktop;
        if (view === 'desk') slides.wheel(screen, event);
      }}
      style={{
        // The layers of the shell count among themselves: menus and tips of the page lie over all.
        layout: { position: 'absolute', inset: insets(0), overflow: 'hidden', zIndex: 0 },
        // Text without a colour takes that of the page around, which may be of the other mode.
        typography: { color: colorToken('textPrimary') },
        selectNone: true,
      }}
    >
      {view === 'overview' &&
        overview.open &&
        screens.map((screen) => <Backstage key={screen.id} screen={screen} />)}
      {screens.map((screen) => (
        <Ground key={screen.id} screen={screen} slides={slides} />
      ))}
      {held?.preview && (
        <Box
          style={{
            layout: {
              position: 'absolute',
              inset: insets(0),
              zIndex: Math.max(1, desktop.order.indexOf(held.window) * 2 + 1),
            },
            pointerEvents: 'none',
          }}
        >
          <Preview rect={held.preview} />
        </Box>
      )}
      {drawn.map(({ window, screen, spread: place }) => (
        <DesktopWindow
          key={window.id}
          window={window}
          frame={screen.frame}
          z={(desktop.order.indexOf(window.id) + 1) * 2}
          layer={
            window.space === EVERYWHERE || held?.window === window.id
              ? RESTING
              : slides.layer(`window-${window.id}`, screen.id, window.space)
          }
          spread={place}
          away={awayOf(window, screen, place)}
          inert={spread || view === 'launchpad' || window.minimized}
        />
      ))}
      {views.map(({ screen, windows, spreads }) => (
        <Above
          key={screen.id}
          screen={screen}
          windows={windows}
          spreads={spreads}
          overview={overview}
          onOverview={(change) => setOverview((before) => ({ ...before, ...change }))}
        />
      ))}
      <Box style={{ layout: { position: 'absolute', zIndex: 8000 } }}>
        <Question />
        <AppQuestions />
      </Box>
    </Box>
  );
}

export interface DesktopProps {
  readonly ports: DesktopPorts;
  /** The first one has the dock. Their places count from the corner of this component. */
  readonly screens: readonly ScreenLayout[];
  /** What the shell starts with where the store has nothing. */
  readonly wishes?: Partial<Wishes>;
  /** For a test or a tool beside the shell. */
  readonly onShell?: (shell: DesktopShell) => void;
}

function InFront({ children }: { readonly children: React.ReactNode }) {
  const { desktop, wishes } = useShellState();
  const wallpaper = useWallpaper(spaceOn(desktop, desktop.screen));
  return (
    <Themed wishes={wishes} wallpaper={wallpaper}>
      {children}
    </Themed>
  );
}

/** The whole shell over its ports. It fills the box it is in. */
export function Desktop({ ports, screens, wishes, onShell }: DesktopProps): React.ReactElement {
  const [shell] = React.useState(
    () => new DesktopShell(ports, withInsets(screens, { ...WISHES.dock, ...wishes?.dock }), wishes),
  );
  const [slides] = React.useState(() => new Slides(shell));
  const { dock } = React.useSyncExternalStore(shell.subscribe, shell.calm, shell.calm).wishes;
  React.useEffect(() => {
    onShell?.(shell);
    const stop = shell.start();
    return () => {
      slides.stop();
      stop();
    };
  }, [shell, slides, onShell]);
  React.useLayoutEffect(() => shell.screens(withInsets(screens, dock)), [shell, screens, dock]);
  return (
    <ShellProvider value={shell}>
      <InFront>
        <Surface slides={slides} />
      </InFront>
    </ShellProvider>
  );
}
