/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { englishOf } from '../locale/languages/english.js';
import { useTranslation } from '../locale/i18n.js';
import { CastOverlay } from '../cast/overlay.js';
import * as React from 'react';
import { insets, px, colorToken, SolidMaterial, type UiMotionSpec } from '@kgx/ir';
import type { HostMotionLayerHandle } from '@kgx/host';

import { spaceOn, type Screen, type Rect } from '@kgx/spaces';
import {
  type ResolvedWallpaper,
  Box,
  Button,
  KgxUiThemeScope,
  PopoverShield,
  Row,
  createSpring,
  useKgxUi,
  useResolvedWallpaper,
} from '@kgx/ui';
import { SystemTimeLocaleProvider, useSystemTimeLocale } from '../locale/system.js';
import { usePort, useShell, useShellSelector } from '../view/context.js';
import { useWallpaper } from '../view/wallpaper.js';
import { LiquidGlassClock, LockWallpaperLayer } from './clock.js';
import { LoginUserCluster } from './login.js';
import { LockNowPlaying } from './now-playing.js';
import { idlePhase, type LockPreferences } from './preferences.js';
import type { LockScreenController, LockSnapshot } from './controller.js';

interface Props {
  controller: LockScreenController;
  state: LockSnapshot;
  prefs: LockPreferences;
}
import { LockStatusBar } from '../view/status.js';
function LockDisplay({ screen, primary, ...props }: Props & { screen: Screen; primary: boolean }) {
  const space = useShellSelector((s) => spaceOn(s.desktop, screen.id));
  const wallpaper = useResolvedWallpaper(useWallpaper(space));
  return (
    <LockSurfaceView
      {...props}
      primary={primary}
      frame={screen.frame}
      wallpaper={wallpaper}
      status={<LockStatusBar camera={props.state.camera} />}
    />
  );
}
export function LockSurfaceView({
  frame,
  primary,
  wallpaper,
  status,
  ...props
}: Props & {
  frame: Rect;
  primary: boolean;
  wallpaper: ResolvedWallpaper;
  status?: React.ReactNode;
}) {
  const t = useTranslation();

  const { controller, state, prefs } = props;
  const { x, y, width, height } = frame;
  const showClock = prefs.clock !== 'never' && (!state.saver || prefs.clock === 'always');
  const size = Math.round(Math.min(width * 0.28, height * 0.18, prefs.zoom ? 205 : 166));
  const leaving = state.phase === 'UNLOCKING';
  const layer = React.useRef<HostMotionLayerHandle>(null);
  React.useLayoutEffect(() => {
    if (prefs.reducedMotion) {
      layer.current?.set({ scale: 1, y: 0, opacity: 1 });
      return;
    }
    const spring = createSpring(leaving ? 1 : 0, 490, 39, (value) => {
      layer.current?.set({
        scale: leaving ? 1 : 0.96 + value * 0.04,
        y: leaving ? (value - 1) * 12 : 0,
        opacity: Math.min(1, Math.max(0, value)),
      });
    });
    spring.paint();
    spring.set(leaving ? 0 : 1);
    return () => spring.stop();
  }, [leaving, prefs.reducedMotion]);
  const fill = { position: 'absolute' as const, inset: insets(0) };
  const center = { position: 'absolute' as const, alignItems: 'center' as const, width: px(width) };
  return (
    <Box
      dataKind="lock-screen"
      dataAttrs={{ 'data-state': state.phase, 'data-primary': String(primary) }}
      style={{
        layout: {
          position: 'absolute',
          inset: { top: px(y), left: px(x) },
          width: px(width),
          height: px(height),
          overflow: 'hidden',
        },
        material: new SolidMaterial(colorToken('shadow', 1)),
      }}
    >
      {!state.blank && (
        <>
          <LockWallpaperLayer wallpaper={wallpaper} />
          <Box style={{ layout: fill }} motionLayerRef={layer}>
            {showClock && height > 395 && (
              <Box
                style={{
                  layout: { ...center, inset: { top: px(Math.max(44, height * 0.094)) } },
                  opacity: primary ? 1 : 0.68,
                }}
              >
                <LiquidGlassClock
                  prefs={prefs}
                  size={size}
                  wallpaper={wallpaper}
                  surface={{ width, height, top: Math.max(44, height * 0.094) }}
                />
              </Box>
            )}
          </Box>
          {primary && !state.saver && (
            <>
              {status}
              {primary && <CastOverlay locked />}
              <Box
                style={{
                  layout: {
                    ...center,
                    inset: { bottom: px(prefs.power ? 248 : 196) },
                  },
                }}
              >
                <LockNowPlaying />
              </Box>
              <Box
                style={{
                  layout: {
                    ...center,
                    inset: { bottom: px(prefs.power ? 68 : Math.max(8, height * 0.035)) },
                  },
                }}
              >
                <LoginUserCluster {...props} />
              </Box>
              {prefs.power && (
                <Row
                  gapPx={10}
                  justify="center"
                  style={{ layout: { ...center, inset: { bottom: px(20) } } }}
                >
                  {(['sleep', 'restart', 'shut-down'] as const).map((action, i) => (
                    <Button
                      key={action}
                      variant={prefs.opaque ? 'filled' : 'glass'}
                      size="sm"
                      onClick={() => controller.platform.power.perform(action)}
                    >
                      {t((['Sleep', 'Restart', 'Shut Down'] as const)[i])}
                    </Button>
                  ))}
                </Row>
              )}
            </>
          )}
        </>
      )}
    </Box>
  );
}

export function LockScreenOverlay({ controller, state, prefs }: Props) {
  const system = useSystemTimeLocale();
  const { screens, screen } = useShellSelector((s) => s.desktop);
  const { viewport } = useKgxUi();
  const still = prefs.reducedMotion || viewport.reducedMotion;
  const leaving = state.phase === 'UNLOCKING';
  return (
    <SystemTimeLocaleProvider
      value={
        system.applyLanguageToLoginWindow
          ? system
          : { ...system, preferredLanguages: [englishOf(system.region)] }
      }
    >
      <KgxUiThemeScope mode="dark">
        <Box
          style={{
            layout: { position: 'absolute', inset: insets(0), zIndex: 10000 },
            material: new SolidMaterial(colorToken('shadow', 1)),
          }}
          motion={{
            initial: { opacity: 0 },
            animate: { opacity: leaving ? 0 : 1 },
            delayMs: leaving ? 145 : 0,
            durationMs: still ? 100 : 205,
            ease: 'easeOut',
          }}
        >
          {screens.map((s) => (
            <LockDisplay
              key={s.id}
              screen={s}
              primary={s.id === screen}
              controller={controller}
              state={state}
              prefs={{
                ...prefs,
                reducedMotion: still,
                opaque: prefs.opaque || viewport.reducedTransparency || prefs.contrast,
              }}
            />
          ))}
        </Box>
      </KgxUiThemeScope>
    </SystemTimeLocaleProvider>
  );
}

function useWebIdle(controller: LockScreenController, prefs: LockPreferences) {
  const { battery } = useShell().ports;
  const plugged = usePort(battery).plugged;
  React.useEffect(() => controller.start(), [controller]);
  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    let last = Date.now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const steps = [prefs.saver, plugged ? prefs.mains : prefs.battery].filter((t) => t >= 0);
    if (prefs.grace >= 0 && steps.length) steps.push(Math.min(...steps) + prefs.grace);
    const check = () => {
      clearTimeout(timer);
      const elapsed = Date.now() - last;
      const { saver, blank, locked } = idlePhase(prefs, plugged, elapsed);
      controller.idle(saver, blank, locked);
      const next = Math.min(...steps.map((t) => t * 1000).filter((t) => t > elapsed));
      if (Number.isFinite(next)) timer = setTimeout(check, next - elapsed);
    };
    const wake = (event: Event) => {
      const before = controller.state();
      const expired = steps.length > 0 && Date.now() - last >= Math.min(...steps) * 1000;
      if (before.saver || before.blank || expired) {
        check();
        event.preventDefault();
        event.stopImmediatePropagation();
      }
      last = Date.now();
      if (before.saver || before.blank || expired) {
        controller.wake();
        check();
      }
    };
    const visible = () => {
      check();
      controller.visibility(!document.hidden && !controller.state().blank);
    };
    const events = ['pointerdown', 'pointermove', 'keydown', 'wheel'] as const;
    for (const name of events) window.addEventListener(name, wake, true);
    document.addEventListener('visibilitychange', visible);
    check();
    return () => {
      for (const name of events) window.removeEventListener(name, wake, true);
      document.removeEventListener('visibilitychange', visible);
      clearTimeout(timer);
    };
  }, [controller, plugged, prefs.saver, prefs.mains, prefs.battery, prefs.grace]);
}

/** Only for Studio. The native session is sealed by the compositor, never a desktop child. */
export function WebLockGate({
  controller,
  children,
}: {
  controller: LockScreenController;
  children: React.ReactNode;
}) {
  const state = React.useSyncExternalStore(
    controller.subscribe,
    controller.state,
    controller.state,
  );
  const prefs = useShellSelector((s) => s.wishes.lock);
  const still = useKgxUi().viewport.reducedMotion || prefs.reducedMotion;
  const hidden = state.phase !== 'UNLOCKED' && state.phase !== 'UNLOCKING';
  const [covered, cover] = React.useState(hidden);
  useWebIdle(controller, prefs);
  React.useLayoutEffect(() => {
    if (!hidden) {
      cover(false);
      return;
    }
    const timer = setTimeout(() => cover(true), still ? 110 : 280);
    return () => clearTimeout(timer);
  }, [hidden, still]);
  const motion: UiMotionSpec = {
    initial: false,
    animate: {
      opacity: hidden ? 0 : 1,
      ...(still ? {} : { scale: hidden ? 0.96 : 1, blur: hidden ? 10 : 0 }),
    },
    durationMs: still ? 100 : 280,
    ease: [0.22, 1, 0.36, 1],
  };
  return (
    <>
      <React.Activity mode={covered ? 'hidden' : 'visible'}>
        <Box
          motion={motion}
          style={{
            layout: { position: 'absolute', inset: insets(0) },
            pointerEvents: hidden ? 'none' : 'auto',
          }}
        >
          <PopoverShield value={hidden}>{children}</PopoverShield>
        </Box>
      </React.Activity>
      {state.phase !== 'UNLOCKED' && <LockScreenOverlay {...{ controller, state, prefs }} />}
    </>
  );
}
