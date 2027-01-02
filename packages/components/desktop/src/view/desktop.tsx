/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, insets } from '@kgx/ir';
import { focusNode } from '@kgx/shell';
import {
  EVERYWHERE,
  screenOf,
  windowsOn,
  type ModelWindow,
  type Screen,
  type Spread,
} from '@kgx/spaces';
import { Box, KgxWallpaperProvider, useKgxUi } from '@kgx/ui';
import type { DesktopPorts } from '../core/ports.js';
import { DesktopShell, type ShellState } from '../core/shell.js';
import { globalWallpaperManager } from '../core/wallpapers.js';
import { useAutomaticZone } from '../locale/automatic.js';
import { WISHES, type Wishes } from '../core/wishes.js';
import type { LockScreenController } from '../lock/controller.js';
import { WebLockGate } from '../lock/screen.js';
import { travelOf } from '../gestures/travel.js';
import { Above } from './above.js';
import { Backstage, MinimizedBackstage } from './backstage.js';
import { isCovered } from './apps/covered.js';
import { ShellProvider, usePortSelector, useShell, useShellSelector } from './context.js';
import { Part, ShellGuard } from '../system/panic/index.js';
import { Watches } from '../system/watches.js';
import { dockHome, readDockShape, withInsets, type ScreenLayout } from '../system/edge.js';
import { DesktopGrid } from './items/grid.js';
import { Ground, Preview } from './ground.js';
import { useLeaving, useRestoringFromDock } from './leaving.js';
import { computeDesktopOcclusion, NO_OCCLUSION } from './occlusion.js';
import { OVERVIEW, overviewSpread, overviewWindows, type OverviewState } from './overview.js';
import { AppQuestions, Question } from './question.js';
import { SystemFileDialog } from './file-dialog.js';
import {
  ActiveSystemPrompts,
  DesktopDialogOutlet,
  DesktopSystemDialogProvider,
} from './system-dialogs.js';
import { DesktopMenuOutlet, DesktopSystemMenuProvider } from '../system/menu-outlet.js';
import { ShortcutsService } from '../programs/shortcuts/shell/status.js';
import { RESTING, Slides } from './slides.js';
import { InFront } from './themed.js';
import { DesktopWindow } from './window.js';
import { DesktopWidgetLayer } from '../widgets/view/desktop-layer.js';
import { DesktopPrivacyOverlays } from '../privacy/overlays.js';
import { NearbyIncoming } from '../nearby/chrome.js';
import { VoiceOverLayer } from '../voiceover/view/layer.js';
import { useTranslation } from '../locale/i18n.js';

const NO_WINDOWS: readonly ModelWindow[] = [];
const NO_SPREADS: readonly Spread[] = [];
const EMPTY_RECTS: readonly import('@kgx/spaces').Rect[] = [];

interface SurfaceSlice {
  readonly desktop: ShellState['desktop'];
  readonly view: ShellState['view'];
  readonly heldId: number | null;
}

function sameWindowExceptPosition(a: ModelWindow | undefined, b: ModelWindow | undefined): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.id === b.id &&
    a.app === b.app &&
    a.title === b.title &&
    a.space === b.space &&
    a.minimized === b.minimized &&
    a.resizable === b.resizable &&
    a.zone === b.zone &&
    a.rect.width === b.rect.width &&
    a.rect.height === b.rect.height
  );
}

function sameDesktopWhileDragging(a: SurfaceSlice, b: SurfaceSlice): boolean {
  if (a.view !== b.view || a.heldId !== b.heldId) return false;
  if (a.desktop === b.desktop) return true;
  const heldId = a.heldId;
  if (heldId === null) return false;
  const da = a.desktop;
  const db = b.desktop;
  if (
    da.order !== db.order ||
    da.apps !== db.apps ||
    da.focused !== db.focused ||
    da.current !== db.current ||
    da.screen !== db.screen ||
    da.screens !== db.screens ||
    da.spaces !== db.spaces ||
    da.bare !== db.bare
  ) {
    return false;
  }
  const wa = da.windows;
  const wb = db.windows;
  if (wa === wb) return true;
  const keysA = Object.keys(wa);
  if (keysA.length !== Object.keys(wb).length) return false;
  for (const key of keysA) {
    const id = Number(key);
    if (id === heldId) {
      if (!sameWindowExceptPosition(wa[id], wb[id])) return false;
    } else if (wa[id] !== wb[id]) {
      return false;
    }
  }
  return true;
}

function sameClientLooks(
  a: readonly import('@kgx/spaces').ClientWindowState[],
  b: readonly import('@kgx/spaces').ClientWindowState[],
): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const wa = a[i]!;
    const wb = b[i]!;
    if (wa === wb) continue;
    if (wa.id !== wb.id || wa.wantsFrame !== wb.wantsFrame || wa.fullscreen !== wb.fullscreen) {
      return false;
    }
    const ba = wa.backdrop;
    const bb = wb.backdrop;
    if (ba === bb) continue;
    if ((ba?.length ?? 0) !== (bb?.length ?? 0)) return false;
    if (ba && bb) {
      for (let j = 0; j < ba.length; j += 1) {
        const ra = ba[j]!;
        const rb = bb[j]!;
        if (ra.x !== rb.x || ra.y !== rb.y || ra.width !== rb.width || ra.height !== rb.height) {
          return false;
        }
      }
    }
  }
  return true;
}

const HeldPreview = React.memo(function HeldPreview({
  order,
}: {
  readonly order: readonly number[];
}): React.ReactElement | null {
  const held = useShellSelector(
    (state) => state.held,
    (a, b) =>
      a?.window === b?.window &&
      a?.preview?.x === b?.preview?.x &&
      a?.preview?.y === b?.preview?.y &&
      a?.preview?.width === b?.preview?.width &&
      a?.preview?.height === b?.preview?.height,
  );
  if (!held?.preview) return null;
  return (
    <Box
      style={{
        layout: {
          position: 'absolute',
          inset: insets(0),
          zIndex: Math.max(1, order.indexOf(held.window) * 2 + 1),
        },
        pointerEvents: 'none',
      }}
    >
      <Preview rect={held.preview} />
    </Box>
  );
});

const Surface = React.memo(function Surface({ slides }: { readonly slides: Slides }) {
  const t = useTranslation();
  const shell = useShell();
  const { desktop, view, heldId } = useShellSelector<SurfaceSlice>(
    (state) => ({ desktop: state.desktop, view: state.view, heldId: state.held?.window ?? null }),
    sameDesktopWhileDragging,
  );
  const dockSide = useShellSelector(({ wishes }) => wishes.dock.side);
  const dockScreen = useShellSelector((state) => state.dockScreen);
  const covered = useShellSelector(isCovered);
  const { viewport, host, contentHost } = useKgxUi();
  React.useSyncExternalStore(slides.subscribe, slides.snapshot, slides.snapshot);
  React.useLayoutEffect(() => {
    slides.still = viewport.reducedMotion;
    slides.sync(desktop);
  }, [slides, desktop, viewport.reducedMotion]);
  const [overview, setOverview] = React.useState(OVERVIEW);
  const [seen, setSeen] = React.useState(view);
  if (seen !== view) {
    setSeen(view);
    setOverview(OVERVIEW);
  }
  const handleOverview = React.useCallback(
    (change: Partial<OverviewState>) => setOverview((before) => ({ ...before, ...change })),
    [],
  );
  const root = React.useRef<unknown>(null);
  React.useEffect(() => {
    if (view === 'desk') focusNode(root.current);
  }, [view]);
  const leaving = useLeaving(desktop.windows, desktop.order);
  const restoring = useRestoringFromDock(desktop.windows);
  const { screens } = desktop;
  const dockFrame = dockHome(screens, dockSide, dockScreen)?.frame;
  const spread = view === 'overview' || view === 'app-windows';
  const clientWindows = usePortSelector(
    shell.ports.windows,
    ({ windows }) => windows,
    sameClientLooks,
  );
  const clientMap = React.useMemo(
    () => new Map(clientWindows.map((w) => [w.id, w])),
    [clientWindows],
  );
  const appNames = spread
    ? new Map(shell.ports.apps.state().installed.map(({ id, name }) => [id, name]))
    : null;

  const views = screens.map((screen) => {
    if (!spread) return { screen, windows: NO_WINDOWS, spreads: NO_SPREADS };
    const windows = overviewWindows(
      desktop,
      screen,
      view,
      overview.query,
      (app) => appNames?.get(app) ?? app,
    );
    return { screen, windows, spreads: overviewSpread(windows, screen, view, overview.open) };
  });

  // Every window once, over all screens, so that one in the hand goes from screen to screen.
  const shown = new Map<number, { window: ModelWindow; screen: Screen; spread?: Spread }>();
  const shownSpaces = new Set<string>();
  for (const { screen, spreads } of views) {
    for (const id of slides.shown(desktop, screen.id)) {
      shownSpaces.add(id);
      for (const window of windowsOn(desktop, screen.id, id)) {
        shown.set(window.id, { window, screen });
      }
    }
    for (const place of spreads) {
      const window = desktop.windows[place.id];
      if (window) shown.set(place.id, { window, screen, spread: place });
    }
  }
  for (const [id, entry] of leaving) {
    const window = desktop.windows[id] ?? entry.window;
    // Never bleed leaving/minimizing windows from another Space onto a fullscreen or other Space.
    if (window.space !== EVERYWHERE && !shownSpaces.has(window.space)) continue;
    if (!shown.has(id)) shown.set(id, { window, screen: screenOf(desktop, window) });
  }
  // A page keeps the elements where they are and stacks them by index; the engine paints in order.
  const inOrder = desktop.order.flatMap((id, index) => {
    const entry = shown.get(id);
    return entry ? [{ ...entry, z: (index + 1) * 2 }] : [];
  });
  const closingOnly: typeof inOrder = [];
  for (const [id, leave] of leaving) {
    if (leave.kind !== 'close' || desktop.order.includes(id)) continue;
    const entry = shown.get(id);
    if (entry) closingOnly.push({ ...entry, z: leave.z });
  }
  const stacked = closingOnly.length > 0 ? [...inOrder, ...closingOnly] : inOrder;
  const drawn =
    contentHost === host && host.target === 'react-dom'
      ? stacked.toSorted((a, b) => a.window.id - b.window.id)
      : stacked;
  const occlusionByScreen = React.useMemo(() => {
    if (view !== 'desk' || leaving.size > 0 || desktop.bare) {
      return null;
    }
    const result = new Map<string, ReturnType<typeof computeDesktopOcclusion>>();
    for (const screen of screens) {
      const visibleFrontToBack: ModelWindow[] = [];
      for (let i = stacked.length - 1; i >= 0; i -= 1) {
        const entry = stacked[i]!;
        if (entry.screen.id !== screen.id || entry.window.minimized || entry.spread) continue;
        visibleFrontToBack.push(entry.window);
      }
      result.set(
        screen.id,
        computeDesktopOcclusion(visibleFrontToBack, clientMap, undefined, heldId),
      );
    }
    return result;
  }, [view, heldId, leaving.size, desktop.bare, screens, stacked, clientMap]);
  const awayOf = (window: ModelWindow, screen: Screen, place: Spread | undefined) => {
    if (leaving.get(window.id)?.kind === 'close') return 'closing';
    if (place) return undefined;
    if (window.minimized) return 'dock';
    if (spread || covered) return 'faded';
    if (!desktop.bare) return undefined;
    const middle = window.rect.x + window.rect.width / 2;
    return middle < screen.frame.x + screen.frame.width / 2 ? 'left' : 'right';
  };

  const travel = travelOf(shell);
  React.useEffect(() => travel.bind(slides), [travel, slides]);
  const onWheelEvent = React.useCallback(
    (event: Parameters<Slides['wheel']>[1]) => {
      const state = shell.state();
      if (event.zooms && (state.view === 'desk' || state.view === 'launchpad')) {
        if (travel.zoom(event.deltaY)) event.preventDefault();
      } else if (state.view === 'desk') slides.wheel(state.desktop.screen, event);
    },
    [shell, slides, travel],
  );

  // Native paint follows tree order. The gallery must sit above the editable widgets,
  // and those widgets must receive hits before a covering application.
  const editWidgets = useShellSelector((state) => state.widgetGallery === 'desktop');
  const widgets = screens.map((screen) => (
    <DesktopWidgetLayer
      key={`widgets-${screen.id}`}
      screen={screen}
      occluders={occlusionByScreen?.get(screen.id)?.occluders ?? EMPTY_RECTS}
      fullOccluders={occlusionByScreen?.get(screen.id)?.fullOccluders ?? EMPTY_RECTS}
    />
  ));

  return (
    <DesktopSystemDialogProvider>
      <DesktopSystemMenuProvider>
        <Box
          boxRef={root}
          role="application"
          ariaLabel={t('Desktop')}
          dataKind="desktop"
          dataAttrs={{ 'data-view': view }}
          tabIndex={-1}
          onWheelEvent={onWheelEvent}
          style={{
            // The layers of the shell count among themselves: menus and tips of the page lie over all.
            layout: { position: 'absolute', inset: insets(0), overflow: 'hidden', zIndex: 0 },
            // Text without a colour takes that of the page around, which may be of the other mode.
            typography: { fontFamily: 'sans', color: colorToken('textPrimary') },
            selectNone: true,
          }}
        >
          {view === 'overview' &&
            overview.open &&
            screens.map((screen) => <Backstage key={screen.id} screen={screen} />)}
          {screens.map((screen) => (
            <MinimizedBackstage key={`min-${screen.id}`} screen={screen} excluding={leaving} />
          ))}
          {screens.map((screen, index) =>
            index === 0 && shell.ports.items ? (
              <DesktopGrid
                key={screen.id}
                screen={screen}
                port={shell.ports.items}
                slides={slides}
                showItems={view === 'desk' || (view === 'launchpad' && !covered)}
              />
            ) : (
              <Ground key={screen.id} screen={screen} slides={slides} />
            ),
          )}
          {!editWidgets && widgets}
          <HeldPreview order={desktop.order} />
          {drawn.map(({ window, screen, spread: place, z }) => {
            const closing = leaving.get(window.id)?.kind === 'close';
            const occluded =
              !place &&
              !closing &&
              !window.minimized &&
              window.id !== heldId &&
              (occlusionByScreen?.get(screen.id) ?? NO_OCCLUSION).occludedIds.has(window.id);
            return (
              <DesktopWindow
                key={window.id}
                window={window}
                frame={screen.frame}
                dockSide={dockSide}
                dockFrame={dockFrame}
                z={z}
                layer={
                  window.space === EVERYWHERE || heldId === window.id || closing
                    ? RESTING
                    : slides.layer(`window-${window.id}`, screen.id, window.space)
                }
                spread={place}
                away={awayOf(window, screen, place)}
                fromDock={restoring.has(window.id)}
                inert={spread || covered || window.minimized || closing}
                occluded={occluded}
              />
            );
          })}
          {editWidgets && widgets}
          {views.map(({ screen, windows, spreads }) => (
            <Above
              key={screen.id}
              screen={screen}
              windows={windows}
              spreads={spreads}
              overview={overview}
              onOverview={handleOverview}
            />
          ))}
          <SystemFileDialog />
          <ActiveSystemPrompts />
          <ShortcutsService />
          <DesktopDialogOutlet />
          <DesktopMenuOutlet />
          <Part name="Privacy">
            <DesktopPrivacyOverlays />
          </Part>
          <NearbyIncoming />
          <Question />
          <AppQuestions />
          <VoiceOverLayer screens={desktop.screens} />
        </Box>
      </DesktopSystemMenuProvider>
    </DesktopSystemDialogProvider>
  );
});

export interface DesktopProps {
  readonly webLock?: LockScreenController;
  readonly ports: DesktopPorts;
  /** The first one has the dock. Their places count from the corner of this component. */
  readonly screens: readonly ScreenLayout[];
  /** What the shell starts with where the store has nothing. */
  readonly wishes?: Partial<Wishes>;
  /** The shell before this one fell. The person is told, and goes on from there. */
  readonly fell?: boolean;
  /** For a test or a tool beside the shell. */
  readonly onShell?: (shell: DesktopShell) => void;
}

/** The whole shell over its ports. It fills the box it is in. */
export function Desktop({
  webLock,
  ports,
  screens,
  wishes,
  fell,
  onShell,
}: DesktopProps): React.ReactElement {
  const [shell] = React.useState(
    () => new DesktopShell(ports, withInsets(screens, { ...WISHES.dock, ...wishes?.dock }), wishes),
  );
  const [slides] = React.useState(() => new Slides(shell));
  const [readDock] = React.useState(() => readDockShape(shell));
  const dock = React.useSyncExternalStore(shell.subscribeCalm, readDock, readDock);
  useAutomaticZone(shell);
  const onShellRef = React.useRef(onShell);
  onShellRef.current = onShell;
  React.useEffect(() => {
    onShellRef.current?.(shell);
    const stop = shell.start();
    return () => {
      slides.stop();
      stop();
    };
  }, [shell, slides]);
  const readCalled = (): string | null => shell.calm().dockScreen;
  const called = React.useSyncExternalStore(shell.subscribeCalm, readCalled, readCalled);
  React.useLayoutEffect(
    () => shell.screens(withInsets(screens, dock, called)),
    [shell, screens, dock, called],
  );
  const surface = (
    <>
      <Surface slides={slides} />
      <Watches />
    </>
  );
  return (
    <KgxWallpaperProvider manager={globalWallpaperManager()}>
      <ShellProvider value={shell}>
        <InFront>
          <ShellGuard fell={fell} session={ports.session}>
            {webLock?.platform.env === 'web' ? (
              <WebLockGate controller={webLock}>{surface}</WebLockGate>
            ) : (
              surface
            )}
          </ShellGuard>
        </InFront>
      </ShellProvider>
    </KgxWallpaperProvider>
  );
}
