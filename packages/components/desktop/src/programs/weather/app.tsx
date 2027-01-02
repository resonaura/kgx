/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { formatMoment, useSystemTimeLocale } from '../../locale/system.js';
import * as React from 'react';
import { corners, insets, pct, px, rgba, SolidMaterial, transparentColor } from '@kgx/ir';
import { readScrollTop, type HostBounds } from '@kgx/host';
import {
  ActionMenu,
  Box,
  Button,
  KgxIcon,
  KgxUiThemeScope,
  ProgressiveBlur,
  Row,
  ScrollView,
  Text,
  WindowControls,
  type MenuEntry,
  WINDOW_LIGHTS_INSET,
} from '@kgx/ui';
import { useBackdrop } from '../files.js';
import type { ProgramWindow } from '../host.js';
import { useWindowKeys } from '../keys.js';
import { computeSolarArc, localMinutes } from './astro.js';
import { timeText } from '../../locale/time/hours.js';
import { HERO_TEXT_SHADOW, WeatherBento } from './bento.js';
import { describeWmo, formatTemp, isRainyScene, isSnowyScene, resolveLiveScene } from './codes.js';
import { INK_MUTED, INK_PRIMARY, INK_SECONDARY, WeatherSurfaceContext } from './card.js';
import {
  createBoundsRegistry,
  setViewportBounds,
  WeatherPrecipitationOverlay,
  WeatherSkyBackdrop,
  WeatherSkyDetailOverlay,
} from './scene.js';
import { LivelyContext, PausedContext } from './live/frames.js';
import { useWindowVisible } from '../../view/occlusion.js';
import { atNow } from './live/kept.js';
import { pressWeatherKey } from './live/menus.js';
import { SkyRenderer, skyPaletteOf } from './sky.js';
import { WeatherSidebar, WEATHER_SIDEBAR_WIDTH } from './sidebar.js';
import { WeatherFullscreenMap } from './map/fullscreen.js';
import type { WeatherSession } from './store.js';
import type { AtmosphereOverride, TempUnit } from './types.js';
import { useLocalize, useTranslation } from '../../locale/i18n.js';

const ATMOSPHERE_CHOICES: readonly {
  readonly value: AtmosphereOverride;
  readonly label: string;
}[] = [
  { value: 'live', label: 'Live Telemetry' },
  { value: 'rain', label: 'Pacific Rain (Bounce)' },
  { value: 'heavy-rain', label: 'Storm Downpour' },
  { value: 'thunderstorm', label: 'Thunderstorm' },
  { value: 'snow', label: 'Winter Snowfall' },
  { value: 'clear-day', label: 'Clear Sky Day' },
  { value: 'sunset', label: 'Yuzu Golden Dusk' },
  { value: 'clear-night', label: 'Starry Night' },
  { value: 'fog', label: 'Coastal Mist' },
];

/**
 * YuzuOS Weather: zero-API-key live atmospheric telemetry (Open-Meteo), realistic volumetric
 * FBM cloud sky effects, and rain-bounce glass card collision physics built strictly on KGX primitives.
 */
export function WeatherApp({
  window,
  session,
}: {
  readonly window: ProgramWindow;
  readonly session: WeatherSession;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const system = useSystemTimeLocale();
  const stored = React.useSyncExternalStore(
    session.state.subscribe,
    session.state.state,
    session.state.state,
  );
  const unit: TempUnit = system.temperatureUnit === 'fahrenheit' ? 'f' : 'c';
  const state = { ...stored, unit };
  useBackdrop(window, state.sidebarOpen ? WEATHER_SIDEBAR_WIDTH : 0);
  const [contentWidth, setContentWidth] = React.useState(960);
  const [scrolled, setScrolled] = React.useState(false);
  const [atmoMenuOpen, setAtmoMenuOpen] = React.useState(false);
  const [fullscreenMap, setFullscreenMap] = React.useState(false);
  const registryRef = React.useRef(createBoundsRegistry());
  const scrollRef = React.useRef<unknown>(null);
  const skyRef = React.useRef<SkyRenderer | null>(null);
  if (!skyRef.current) skyRef.current = new SkyRenderer();

  const ground = useWindowKeys(window);
  const visible = useWindowVisible();
  const lively = visible && window.controls?.active !== false;
  const [now, setNow] = React.useState(Date.now);
  React.useEffect(() => {
    session.hydrateAll();
    void session.locate(false);
  }, [session]);
  // The clock of the place goes on, and so does the forecast.
  React.useEffect(() => {
    if (!visible) return undefined;
    const timer = setInterval(() => {
      setNow(Date.now());
      if (typeof document === 'undefined' || !document.hidden) session.keepFresh();
    }, 60_000);
    return () => clearInterval(timer);
  }, [session, visible]);

  const read = session.activeSnapshot();
  const snapshot = React.useMemo(
    () => atNow(read, Math.max(now, read.fetchedAt)) ?? read,
    [read, now],
  );
  const today = snapshot.daily[0];
  const solar = computeSolarArc(
    snapshot.localIsoTime,
    today?.sunrise ?? '2026-12-24T07:30',
    today?.sunset ?? '2026-12-24T17:00',
    snapshot.location.latitude,
  );
  const liveScene = resolveLiveScene(snapshot.current, solar.elevationDeg);
  const scene = state.atmosphere === 'live' ? liveScene : state.atmosphere;
  const palette = skyPaletteOf(scene);
  const precipActive = isRainyScene(scene) || isSnowyScene(scene);
  const isLoading = state.loadingIds.includes(snapshot.location.id);
  const wmo = describeWmo(snapshot.current.weatherCode);

  const surfaceCtx = React.useMemo(
    () => ({
      registry: registryRef,
      cardTint: palette.cardTint,
      accent: palette.accent,
      accentCss: palette.accentCss,
      scene,
      trackBounds: precipActive,
    }),
    [palette.accent, palette.accentCss, palette.cardTint, precipActive, scene],
  );

  const handleViewportBounds = React.useCallback((bounds: HostBounds) => {
    setViewportBounds(registryRef.current, bounds);
  }, []);

  const handleScroll = React.useCallback(() => {
    const top = readScrollTop(scrollRef.current);
    registryRef.current.scrollTop = top;
    setScrolled(top > 120);
  }, []);

  const handleCloseSidebar = React.useCallback(() => session.setSidebarOpen(false), [session]);
  const handleDayChange = React.useCallback(
    (next: string | null) => session.setDay(next),
    [session],
  );
  const handleModeChange = React.useCallback(
    (next: typeof state.mode) => session.setMode(next),
    [session],
  );
  const handleMapLayerChange = React.useCallback(
    (next: typeof state.mapLayer) => session.setMapLayer(next),
    [session],
  );

  const atmosphereItems: readonly MenuEntry[] = ATMOSPHERE_CHOICES.map((choice) => ({
    label: localize(choice.label),
    checked: state.atmosphere === choice.value,
    onSelect: () => {
      session.setAtmosphere(choice.value);
      setAtmoMenuOpen(false);
    },
  }));

  const localClock = timeText(system, localMinutes(now, snapshot.utcOffsetSeconds));

  return (
    <PausedContext.Provider value={!visible}>
      <LivelyContext.Provider value={lively}>
        <WeatherSurfaceContext.Provider value={surfaceCtx}>
          <Box
            boxRef={ground}
            tabIndex={0}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && fullscreenMap) {
                setFullscreenMap(false);
                event.preventDefault();
                event.stopPropagation();
                return;
              }
              if (!pressWeatherKey(session, event)) return;
              event.preventDefault();
              event.stopPropagation();
            }}
            dataKind="weather-app"
            dataAttrs={{ 'data-scene': scene, 'data-mode': state.mode }}
            style={{
              layout: {
                position: 'relative',
                width: pct(100),
                height: pct(100),
                display: 'flex',
                direction: 'row',
                overflow: 'hidden',
              },
              typography: { color: INK_PRIMARY },
            }}
          >
            {state.sidebarOpen && (
              <WeatherSidebar
                session={session}
                state={state}
                controls={window.controls}
                hasWindowBackdrop={window.backdrop !== undefined}
                onClose={handleCloseSidebar}
              />
            )}

            {/* The sky is dark in every scene, and so is all that lies over it. */}
            <KgxUiThemeScope mode="dark">
              <Box
                onBoundsChange={handleViewportBounds}
                onLayout={(m) => {
                  if (m.width > 0) setContentWidth(Math.round(m.width));
                }}
                style={{
                  layout: {
                    position: 'relative',
                    flexGrow: 1,
                    minWidth: px(0),
                    height: pct(100),
                    display: 'flex',
                    direction: 'column',
                    overflow: 'hidden',
                    zIndex: 4,
                  },
                }}
              >
                <WeatherSkyBackdrop
                  scene={scene}
                  windSpeed={snapshot.current.windSpeed}
                  locationId={snapshot.location.id}
                  skyRef={skyRef as React.RefObject<SkyRenderer>}
                />

                <WeatherSkyDetailOverlay
                  scene={scene}
                  skyRef={skyRef as React.RefObject<SkyRenderer>}
                />
                {/* Floating translucent top bar over sky with native glass buttons */}
                <Box
                  style={{
                    layout: {
                      position: 'relative',
                      width: pct(100),
                      height: px(52),
                      flexShrink: 0,
                      display: 'flex',
                      direction: 'row',
                      alignItems: 'center',
                      justifyContent: 'between',
                      padding: insets(0, 14, 0, state.sidebarOpen ? 14 : WINDOW_LIGHTS_INSET),
                      zIndex: 25,
                    },
                    material: new SolidMaterial(
                      scrolled ? rgba(10, 18, 30, 0.34) : transparentColor,
                    ),
                  }}
                >
                  {scrolled && (
                    <ProgressiveBlur
                      edge="top"
                      maxRadius={16}
                      start={0}
                      style={{
                        layout: { position: 'absolute', inset: insets(0), zIndex: -1 },
                        pointerEvents: 'none',
                      }}
                    />
                  )}

                  <Row align="center" gapPx={8}>
                    {!state.sidebarOpen && window.controls && (
                      <WindowControls {...window.controls} />
                    )}
                    {!state.sidebarOpen && (
                      <Button
                        variant="glass"
                        size="sm"
                        icon={<KgxIcon name="panel-left" size={14} />}
                        aria-label={t('Show locations sidebar')}
                        title={t('Show locations')}
                        onPress={() => session.setSidebarOpen(true)}
                      />
                    )}
                    {state.statusMessage && (
                      <Box
                        style={{
                          layout: { padding: insets(3, 8) },
                          corners: corners(999, 'round'),
                          material: new SolidMaterial(rgba(12, 20, 32, 0.45)),
                        }}
                      >
                        <Text size={10.5} style={{ typography: { color: INK_MUTED } }}>
                          {t(state.statusMessage.text, {
                            time: formatMoment(system, state.statusMessage.at, {
                              timeStyle: 'short',
                            }),
                          })}
                        </Text>
                      </Box>
                    )}
                  </Row>

                  {scrolled && (
                    <Row
                      align="center"
                      justify="center"
                      gapPx={8}
                      style={{
                        layout: {
                          position: 'absolute',
                          inset: { left: px(0), right: px(0) },
                          display: 'flex',
                          justifyContent: 'center',
                        },
                        pointerEvents: 'none',
                      }}
                    >
                      <Text
                        size={14}
                        weight={700}
                        style={{ typography: { color: INK_PRIMARY, shadows: HERO_TEXT_SHADOW } }}
                      >
                        {localize(snapshot.location.name)}
                      </Text>
                      <Text
                        size={13.5}
                        weight={500}
                        style={{ typography: { color: INK_SECONDARY, tabularNums: true } }}
                      >
                        {`${formatTemp(snapshot.current.temperature, state.unit)} · ${localize(wmo.short)}`}
                      </Text>
                    </Row>
                  )}

                  <Row align="center" gapPx={6}>
                    <ActionMenu
                      open={atmoMenuOpen}
                      onOpenChange={setAtmoMenuOpen}
                      items={atmosphereItems}
                      aria-label={t('Atmosphere scene')}
                      trigger={
                        <Button
                          variant="glass"
                          size="sm"
                          icon={<KgxIcon name="sparkles" size={13} />}
                          aria-label={t('Atmosphere scene')}
                          aria-pressed={state.atmosphere !== 'live'}
                          onPress={() => setAtmoMenuOpen((open) => !open)}
                        >
                          {state.atmosphere === 'live' ? t('Live Sky') : t('Preview')}
                        </Button>
                      }
                    />

                    <Button
                      variant="glass"
                      size="sm"
                      loading={isLoading}
                      icon={<KgxIcon name="refresh" size={13} />}
                      aria-label={t('Refresh forecast')}
                      title={t('Refresh forecast')}
                      onPress={() => void session.refresh(snapshot.location.id, true)}
                    />
                  </Row>
                </Box>

                <ScrollView
                  scrollRef={scrollRef}
                  onScroll={handleScroll}
                  style={{
                    layout: {
                      position: 'relative',
                      zIndex: 4,
                      flexGrow: 1,
                      minHeight: px(0),
                      width: pct(100),
                    },
                  }}
                >
                  <WeatherBento
                    snapshot={snapshot}
                    localClock={localClock}
                    unit={state.unit}
                    mode={state.mode}
                    mapLayer={state.mapLayer}
                    day={state.day}
                    onDayChange={handleDayChange}
                    contentWidth={contentWidth}
                    onModeChange={handleModeChange}
                    onMapLayerChange={handleMapLayerChange}
                    onOpenFullscreenMap={() => setFullscreenMap(true)}
                  />
                </ScrollView>

                <WeatherPrecipitationOverlay
                  scene={scene}
                  windSpeed={snapshot.current.windSpeed}
                  registry={registryRef}
                  skyRef={skyRef as React.RefObject<SkyRenderer>}
                />

                {fullscreenMap && (
                  <WeatherFullscreenMap
                    snapshot={snapshot}
                    layer={state.mapLayer}
                    unit={state.unit}
                    sidebarOpen={state.sidebarOpen}
                    onLayerChange={handleMapLayerChange}
                    onClose={() => setFullscreenMap(false)}
                  />
                )}
              </Box>
            </KgxUiThemeScope>
          </Box>
        </WeatherSurfaceContext.Provider>
      </LivelyContext.Provider>
    </PausedContext.Provider>
  );
}
