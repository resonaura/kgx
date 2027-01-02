/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { CastOverlay } from '../cast/overlay.js';
import * as React from 'react';
import { insets, px } from '@kgx/ir';
import { BAR, LevelDisplay, NotificationBanners, Switcher } from '@kgx/shell';
import { mainScreen, spaceOn, type ModelWindow, type Screen, type Spread } from '@kgx/spaces';
import {
  Box,
  computeSolarState,
  EmojiPanel,
  Glass,
  KgxUiThemeScope,
  Text,
  themedEntranceTransform,
  useKgxUi,
  useThemedPresence,
} from '@kgx/ui';
import type { View } from '../core/shell.js';
import { isWallpaper, wallpaperTop } from '../core/wallpapers.js';
import { ScreenBar } from './bar.js';
import { useApps, usePort, useShell, useShellSelector } from './context.js';
import { DockCall, HotCorners } from '../system/corners.js';
import { Part } from '../system/panic/index.js';
import { dockHome } from '../system/edge.js';
import { ScreenDock } from './dock.js';
import { useOverviewLayer } from '../gestures/motion.js';
import { AllPrograms } from './apps/all.js';
import { isCovered } from './apps/covered.js';
import { Overview, type OverviewState } from './overview.js';
import { Search } from './search/search.js';
import { Divider } from './split.js';
import { WidgetGallery } from '../widgets/view/gallery.js';
import { CaptureOverlay, CapturePreviewModal, FloatingThumbnails } from '../capture/index.js';
import { ControlCenterGallery, DesktopEffectsOverlay } from '../controls/index.js';

const MIDDLE = {
  position: 'absolute',
  inset: insets(0),
  display: 'flex',
  direction: 'row',
  alignItems: 'center',
  justifyContent: 'center',
} as const;

const ScreenSwitcher = React.memo(function ScreenSwitcher({ width }: { readonly width: number }) {
  const shell = useShell();
  const {
    switching,
    apps: runningApps,
    strength,
  } = useShellSelector(
    (state) => ({
      switching: state.switching,
      apps: state.desktop.apps,
      strength: state.wishes.strength,
    }),
    (a, b) => a.switching === b.switching && a.apps === b.apps && a.strength === b.strength,
  );
  const apps = useApps();
  if (switching === null) return null;
  return (
    <Box style={{ layout: { ...MIDDLE, zIndex: 7000 }, pointerEvents: 'auto' }}>
      <Switcher
        items={runningApps.map((id) => apps.of(id))}
        selected={switching}
        width={width}
        strength={strength}
        onSelect={(id) => shell.set({ switching: id })}
        onCommit={(id) => shell.release(id)}
        onCancel={() => { shell.set({ switching: null }); const f = shell.state().desktop.focused; if (f !== null) shell.ports.windows.focus(f); }}
      />
    </Box>
  );
});

const ActiveBanners = React.memo(function ActiveBanners({
  banners,
}: {
  readonly banners: readonly string[];
}) {
  const shell = useShell();
  const notifications = usePort(shell.ports.notifications);
  const apps = useApps();
  const shown = React.useMemo(
    () =>
      notifications
        .filter(({ id }) => banners.includes(id))
        .map((note) => ({ ...note, icon: note.icon ?? apps.of(note.appId).icon })),
    [notifications, banners, apps],
  );
  return (
    <Box style={{ pointerEvents: 'auto' }}>
      <NotificationBanners
        notifications={shown}
        onOpen={(id) => {
          shell.dropBanner(id);
          shell.ports.notifications.open(id);
        }}
        onDismiss={shell.ports.notifications.dismiss}
        onAction={shell.ports.notifications.act}
        {...(shell.ports.notifications.reply ? { onReply: shell.ports.notifications.reply } : {})}
        onTimeout={(id) => shell.dropBanner(id)}
      />
    </Box>
  );
});

const ScreenBanners = React.memo(function ScreenBanners() {
  const banners = useShellSelector((state) => state.banners);
  if (banners.length === 0) return null;
  return <ActiveBanners banners={banners} />;
});

const ScreenCaptureLayer = React.memo(function ScreenCaptureLayer({
  screen,
}: {
  readonly screen: Screen;
}): React.ReactElement {
  const shell = useShell();
  const desktop = useShellSelector((state) => state.desktop);
  const orderedWindows = React.useMemo(
    () =>
      desktop.order
        .map((id) => desktop.windows[id])
        .filter((w): w is ModelWindow => w !== undefined && !w.minimized),
    [desktop.order, desktop.windows],
  );
  const handleDropAt = React.useCallback(
    (
      item: import('../capture/types.js').FloatingThumbnailItem,
      clientX: number,
      clientY: number,
    ): boolean => {
      const targetWin = [...orderedWindows]
        .reverse()
        .find(
          (w) =>
            clientX >= w.rect.x &&
            clientX <= w.rect.x + w.rect.width &&
            clientY >= w.rect.y &&
            clientY <= w.rect.y + w.rect.height,
        );
      if (!targetWin) return false;
      void shell.capture.saveArtifactToDesktop(item.artifact.id).then((savedPath) => {
        if (savedPath) shell.openWith(targetWin.app, [savedPath]);
      });
      return true;
    },
    [orderedWindows, shell],
  );
  return (
    <>
      <CaptureOverlay
        controller={shell.capture}
        compositor={shell.ports.windows}
        screen={screen}
        windows={orderedWindows}
      />
      <FloatingThumbnails controller={shell.capture} onDropAt={handleDropAt} />
      <CapturePreviewModal controller={shell.capture} />
    </>
  );
});

const LEVEL_FADE_MS = 280;

const ActiveLevel = React.memo(function ActiveLevel({
  kind,
  open,
}: {
  readonly kind: 'volume' | 'brightness' | 'keyboard-brightness';
  readonly open: boolean;
}) {
  const shell = useShell();
  const { sound: soundPort, display: displayPort } = shell.ports;
  const sound = usePort(soundPort);
  const display = usePort(displayPort);
  const kbdControl = React.useSyncExternalStore(
    shell.controls.subscribe,
    () => shell.controls.state().display.keyboardBrightness,
    () => shell.controls.state().display.keyboardBrightness,
  );
  const value =
    kind === 'brightness'
      ? (display.brightness ?? 0)
      : kind === 'keyboard-brightness'
        ? (display.keyboardBrightness ?? kbdControl)
        : sound.volume;
  return (
    <LevelDisplay kind={kind} value={value} muted={kind === 'volume' && sound.muted} open={open} />
  );
});

const ScreenSearch = React.memo(function ScreenSearch({
  open,
  width,
  height,
}: {
  readonly open: boolean;
  readonly width: number;
  readonly height: number;
}): React.ReactElement | null {
  const { viewport } = useKgxUi();
  const { shown, progress, profile } = useThemedPresence(open, viewport.reducedMotion);
  const genRef = React.useRef(0);
  const prevOpenRef = React.useRef(open);
  if (open && !prevOpenRef.current) genRef.current += 1;
  prevOpenRef.current = open;
  if (!shown) return null;
  const blur =
    !viewport.reducedMotion && profile?.mode !== 'instant' && progress < 0.995
      ? Number(((1 - progress) * 6).toFixed(2))
      : undefined;
  return (
    <Box
      dataKind="search-layer"
      dataAttrs={open ? undefined : { 'data-closing': 'true' }}
      style={{
        layout: { position: 'absolute', inset: insets(0), zIndex: 7000 },
        opacity: profile?.mode === 'instant' ? 1 : progress,
        transform: {
          ...themedEntranceTransform(progress, profile, 0.94),
          ...(!profile ? { translateY: Number(((1 - progress) * -10).toFixed(2)) } : {}),
        },
        ...(blur ? { blur } : {}),
        pointerEvents: open ? 'auto' : 'none',
      }}
    >
      <Search key={genRef.current} open={open} width={width} height={height} />
    </Box>
  );
});

const ScreenLevel = React.memo(function ScreenLevel() {
  const level = useShellSelector((state) => state.level);
  const [kept, setKept] = React.useState<'volume' | 'brightness' | 'keyboard-brightness' | null>(
    level,
  );
  if (level !== null && kept !== level) setKept(level);
  React.useEffect(() => {
    if (level !== null || kept === null) return undefined;
    const timer = setTimeout(() => setKept(null), LEVEL_FADE_MS);
    return () => clearTimeout(timer);
  }, [level, kept]);
  if (kept === null) return null;
  return <ActiveLevel kind={kept} open={level !== null} />;
});

const ScreenEmojiPicker = React.memo(function ScreenEmojiPicker() {
  const shell = useShell();
  const [copied, setCopied] = React.useState<string | null>(null);
  return (
    <Box
      role="dialog"
      ariaLabel="Emoji and Symbols"
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        shell.set({ emojiPicker: false });
      }}
      style={{ layout: { ...MIDDLE, zIndex: 6800 }, pointerEvents: 'auto' }}
    >
      <Box
        ariaHidden
        onPress={() => shell.set({ emojiPicker: false })}
        style={{ layout: { position: 'absolute', inset: insets(0) } }}
      />
      <Glass paddingPx={6} radiusPx={20} style={{ layout: { position: 'relative', zIndex: 1 } }}>
        <EmojiPanel
          onSelect={(emoji) => {
            try {
              void navigator.clipboard?.writeText(emoji);
            } catch {
              // Clipboard unavailable in restricted contexts.
            }
            setCopied(emoji);
          }}
        />
        {copied && (
          <Box style={{ layout: { padding: insets(6, 10, 2, 10) } }}>
            <Text size={11.5} tone="muted">
              Copied {copied} to clipboard
            </Text>
          </Box>
        )}
      </Glass>
    </Box>
  );
});

interface AboveSlice {
  readonly view: View;
  readonly search: boolean;
  readonly emojiPicker: boolean;
  readonly galleryOpen: boolean;
  readonly full: boolean;
  readonly main: boolean;
  /** Whether the dock is here, and the programs that open from it. */
  readonly docked: boolean;
  readonly active: boolean;
  readonly barMode: 'light' | 'dark';
}

const sameAbove = (a: AboveSlice, b: AboveSlice): boolean =>
  a.view === b.view &&
  a.search === b.search &&
  a.emojiPicker === b.emojiPicker &&
  a.galleryOpen === b.galleryOpen &&
  a.full === b.full &&
  a.main === b.main &&
  a.docked === b.docked &&
  a.active === b.active &&
  a.barMode === b.barMode;

/** What lies over the windows of a screen. */
export const Above = React.memo(function Above({
  screen,
  overview,
  windows,
  spreads,
  onOverview,
}: {
  readonly screen: Screen;
  readonly overview: OverviewState;
  readonly windows: readonly ModelWindow[];
  readonly spreads: readonly Spread[];
  readonly onOverview: (change: Partial<OverviewState>) => void;
}) {
  const { view, search, emojiPicker, galleryOpen, full, main, docked, active, barMode } =
    useShellSelector<AboveSlice>(
      ({
        desktop,
        wishes,
        view: currentView,
        search: currentSearch,
        emojiPicker: currentEmoji,
        widgetGallery,
        dockScreen,
      }) => {
        const space = spaceOn(desktop, screen.id);
        const isFull = space?.kind === 'full';
        const wallpaper =
          !wishes.wallpaperAllSpaces && isWallpaper(space?.wallpaper) ? space.wallpaper : wishes.wallpaper;
        const solar =
          wishes.wallpaperBehavior === 'dynamic' ? computeSolarState(new Date(), wishes.solar) : undefined;
        return {
          view: currentView,
          search: currentSearch,
          emojiPicker: currentEmoji,
          galleryOpen: widgetGallery !== null,
          full: isFull,
          main: mainScreen(desktop).id === screen.id,
          docked: dockHome(desktop.screens, wishes.dock.side, dockScreen)?.id === screen.id,
          active: desktop.screen === screen.id,
          barMode:
            isFull || wishes.bar !== 'none'
              ? (wishes.dark ? 'dark' : 'light')
              : wallpaperTop(wallpaper, wishes.dark, wishes.wallpaperBehavior, solar),
        };
      },
      sameAbove,
    );
  const { frame } = screen;
  const overlayLayer = useOverviewLayer(view === 'overview' || view === 'app-windows');
  const covered = useShellSelector(isCovered);
  const spread = view === 'overview' || view === 'app-windows';
  return (
    <Box
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px(frame.x), top: px(frame.y) },
          width: px(frame.width),
          height: px(frame.height),
          overflow: 'hidden',
          zIndex: 4000,
        },
        pointerEvents: 'none',
      }}
    >
      {view === 'desk' && (
        <Box style={{ layout: { position: 'absolute', inset: insets(0) }, pointerEvents: 'none' }}>
          <Box style={{ pointerEvents: 'auto' }}>
            <Divider screen={screen} />
          </Box>
        </Box>
      )}
      {spread && (
        <Box
          {...overlayLayer}
          style={{ layout: { position: 'absolute', inset: insets(0) }, pointerEvents: 'auto' }}
        >
          <Overview
            screen={screen}
            windows={windows}
            spreads={spreads}
            state={overview}
            first={active}
            onChange={onOverview}
          />
        </Box>
      )}
      {docked && (
        <Part name="Apps">
          <AllPrograms screen={screen} open={view === 'launchpad'} />
        </Part>
      )}
      {view !== 'overview' && !covered && (
        <KgxUiThemeScope mode={barMode}>
          <Box style={{ pointerEvents: 'auto' }}>
            <Part name="Menu Bar">
              <ScreenBar screen={screen} full={full} />
            </Part>
          </Box>
        </KgxUiThemeScope>
      )}
      <Box
        hidden={covered}
        style={{
          layout: {
            position: 'absolute',
            inset: { left: px(0), top: px(0) },
            width: px(frame.width),
            height: px(frame.height),
            zIndex: 5000,
          },
          pointerEvents: 'none',
        }}
      >
        <Part name="Dock">
          {docked ? <ScreenDock screen={screen} full={full} /> : <DockCall screen={screen.id} />}
        </Part>
      </Box>
      {active && (
        <Part name="Search">
          <ScreenSearch open={search} width={frame.width} height={frame.height} />
        </Part>
      )}
      {active && emojiPicker && (
        <Part name="Emoji">
          <ScreenEmojiPicker />
        </Part>
      )}
      {active && galleryOpen && (
        <Part name="Widget Gallery">
          <WidgetGallery screen={screen} />
        </Part>
      )}
      {active && (
        <Part name="Control Center Gallery">
          <ControlCenterGallery screen={screen} />
        </Part>
      )}
      {active && (
        <Part name="Switcher">
          <ScreenSwitcher width={frame.width} />
        </Part>
      )}
      {active && (
        <Part name="Screenshot">
          <ScreenCaptureLayer screen={screen} />
        </Part>
      )}
      {active && (
        <Part name="Camera Effects">
          <DesktopEffectsOverlay />
        </Part>
      )}
      <HotCorners screen={screen} />
      {main && (
        <Part name="Screen Mirroring">
          <CastOverlay />
        </Part>
      )}
      {main && (
        <Box
          style={{
            layout: {
              position: 'absolute',
              inset: { right: px(12), top: px(BAR.height + 10) },
              zIndex: 6500,
            },
            pointerEvents: 'none',
          }}
        >
          <Part name="Notifications">
            <ScreenBanners />
          </Part>
          <Part name="Level">
            <ScreenLevel />
          </Part>
        </Box>
      )}
    </Box>
  );
});
