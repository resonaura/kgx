/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { readScrollTop } from '@kgx/host';
import { corners, insets, pct, px, rgba, SolidMaterial, transparentColor } from '@kgx/ir';
import {
  Box,
  Button,
  KgxIcon,
  KgxSpinner,
  Pressable,
  Row,
  ScrollView,
  SearchField,
  Stack,
  Text,
  WindowControls,
  type WindowControlsProps,
  WINDOW_LIGHTS_INSET,
} from '@kgx/ui';
import { useWindowMaterial } from '../../view/material.js';
import { computeSolarArc, formatLocalTimeFromOffset } from './astro.js';
import { describeWmo, formatTemp, glyphForWmo, resolveLiveScene } from './codes.js';
import { INK_MUTED, INK_PRIMARY, INK_SECONDARY, WeatherMiniSky } from './card.js';
import { skyGradientMaterial } from './sky.js';
import type { WeatherSession, WeatherState } from './store.js';
import { WeatherSymbol } from './symbols.js';
import type { TempUnit, WeatherLocation } from './types.js';
import { useSystemTimeLocale } from '../../locale/system.js';
import { useLocalize, useTranslation } from '../../locale/i18n.js';

export const WEATHER_SIDEBAR_WIDTH = 264;
const CARD_HEIGHT = 82;
const CARD_GAP = 8;
const CARD_STRIDE = CARD_HEIGHT + CARD_GAP;
const LIST_TOP_PAD = 2;
const LIST_BOTTOM_PAD = 12;
const VIRTUAL_OVERSCAN = 1;

/** Computes the inclusive virtualized index window for the sidebar city list. */
export function computeVirtualWindow(
  total: number,
  scrollTop: number,
  viewportHeight: number,
): readonly [number, number] {
  if (total <= 0) return [0, -1];
  const start = Math.max(0, Math.floor(scrollTop / CARD_STRIDE) - VIRTUAL_OVERSCAN);
  const end = Math.min(
    total - 1,
    Math.ceil((scrollTop + Math.max(CARD_STRIDE, viewportHeight)) / CARD_STRIDE) + VIRTUAL_OVERSCAN,
  );
  return [start, end];
}

/**
 * Collapsible KGX vibrancy sidebar with zero-key Open-Meteo city search and a virtualized
 * saved-location list where every visible region renders its own live animated mini-sky.
 */
export const WeatherSidebar = React.memo(function WeatherSidebar({
  session,
  state,
  controls,
  hasWindowBackdrop = false,
  onClose,
}: {
  readonly session: WeatherSession;
  readonly state: WeatherState & { readonly unit: TempUnit };
  readonly controls?: WindowControlsProps;
  readonly hasWindowBackdrop?: boolean;
  readonly onClose: () => void;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const system = useSystemTimeLocale();
  const vibrancy = useWindowMaterial('vibrancy');
  const listScrollRef = React.useRef<unknown>(null);
  const [listScrollTop, setListScrollTop] = React.useState(0);
  const [listViewportHeight, setListViewportHeight] = React.useState(520);
  const [query, setQuery] = React.useState('');
  const [results, setResults] = React.useState<readonly WeatherLocation[]>([]);
  const [searching, setSearching] = React.useState(false);
  const [searchError, setSearchError] = React.useState<string | null>(null);
  const [locating, setLocating] = React.useState(false);

  React.useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setSearching(false);
      setSearchError(null);
      return undefined;
    }
    const controller = new AbortController();
    setSearching(true);
    setSearchError(null);
    const timer = setTimeout(() => {
      session
        .search(trimmed, controller.signal)
        .then((found) => {
          if (!controller.signal.aborted) {
            setResults(found);
            setSearching(false);
          }
        })
        .catch(() => {
          if (controller.signal.aborted) return;
          setResults([]);
          setSearching(false);
          setSearchError(t('Unable to search cities offline.'));
        });
    }, 240);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, session]);

  const handleGeolocate = (): void => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setSearchError(t('Geolocation is unavailable in this environment.'));
      return;
    }
    setLocating(true);
    setSearchError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const lat = Number(pos.coords.latitude.toFixed(4));
        const lon = Number(pos.coords.longitude.toFixed(4));
        session.addLocation({
          id: `geo-${lat}-${lon}`,
          name: 'Current Location',
          region: `${lat.toFixed(2)}°, ${lon.toFixed(2)}°`,
          country: 'GPS',
          countryCode: 'LOC',
          latitude: lat,
          longitude: lon,
          isHome: true,
        });
      },
      () => {
        setLocating(false);
        setSearchError(t('Location permission denied or unavailable.'));
      },
      { timeout: 6000 },
    );
  };

  const totalCount = state.locations.length;
  const totalHeight =
    totalCount > 0
      ? LIST_TOP_PAD + totalCount * CARD_STRIDE - CARD_GAP + LIST_BOTTOM_PAD
      : LIST_TOP_PAD + LIST_BOTTOM_PAD;
  const [startIdx, endIdx] = computeVirtualWindow(totalCount, listScrollTop, listViewportHeight);
  const visibleLocations = endIdx >= startIdx ? state.locations.slice(startIdx, endIdx + 1) : [];

  return (
    <Box
      ariaLabel={t('Saved Locations')}
      dataKind="weather-sidebar"
      style={{
        layout: {
          width: px(WEATHER_SIDEBAR_WIDTH),
          height: pct(100),
          flexShrink: 0,
          display: 'flex',
          direction: 'column',
          gap: px(10),
          padding: insets(10, 12, 12, 12),
          zIndex: 12,
        },
        // Let the KGX shell's native vibrancy shine through when window backdrop is active.
        material: hasWindowBackdrop ? new SolidMaterial(transparentColor) : vibrancy,
        border: {
          width: 0,
          style: 'solid',
          color: rgba(255, 255, 255, 0.12),
          sides: { right: { width: 1, color: rgba(255, 255, 255, 0.12) } },
        },
      }}
    >
      <Row
        align="center"
        justify="between"
        gapPx={8}
        style={{ layout: { height: px(32), padding: insets(0, 0, 0, WINDOW_LIGHTS_INSET - 12) } }}
      >
        {controls ? <WindowControls {...controls} /> : <Box />}
        <Row align="center" gapPx={6}>
          <Button
            variant="glass"
            size="sm"
            loading={locating}
            icon={<KgxIcon name="compass" size={14} />}
            aria-label={t('Use current location')}
            title={t('Use current location')}
            onPress={handleGeolocate}
          />
          <Button
            variant="glass"
            size="sm"
            icon={<KgxIcon name="panel-left" size={14} />}
            aria-label={t('Hide locations sidebar')}
            title={t('Hide locations')}
            onPress={onClose}
          />
        </Row>
      </Row>

      <SearchField
        aria-label={t('Search city')}
        placeholder={t('Search any city…')}
        value={query}
        onChange={setQuery}
        size="sm"
        fullWidth
      />

      {searchError && (
        <Text size={11.5} style={{ typography: { color: rgba(255, 174, 162) } }}>
          {searchError}
        </Text>
      )}

      {query.trim().length >= 2 && (
        <Box
          style={{
            layout: { padding: insets(6), maxHeight: px(220), overflow: 'auto' },
            corners: corners(12, 'superellipse', 1.3),
            material: new SolidMaterial(rgba(16, 26, 42, 0.9)),
            border: { width: 1, style: 'solid', color: rgba(255, 255, 255, 0.14) },
          }}
        >
          {searching ? (
            <Row align="center" gapPx={8} paddingPx={6}>
              <KgxSpinner size="sm" />
              <Text size={12} style={{ typography: { color: INK_SECONDARY } }}>
                Searching Open-Meteo…
              </Text>
            </Row>
          ) : results.length === 0 ? (
            <Text
              size={12}
              style={{ layout: { padding: insets(6) }, typography: { color: INK_MUTED } }}
            >
              {t('No matching cities found.')}
            </Text>
          ) : (
            <Stack gapPx={4}>
              {results.map((item) => (
                <Pressable
                  key={item.id}
                  ariaLabel={t('Add {name}, {country}', { name: item.name, country: item.country })}
                  onActivate={() => {
                    session.addLocation(item, true);
                    setQuery('');
                    setResults([]);
                  }}
                  style={{
                    layout: {
                      width: pct(100),
                      padding: insets(7, 8),
                      display: 'flex',
                      direction: 'row',
                      alignItems: 'center',
                      justifyContent: 'between',
                    },
                    corners: corners(8, 'round'),
                    material: new SolidMaterial(transparentColor),
                    cursor: 'pointer',
                    states: { hover: { material: new SolidMaterial(rgba(255, 255, 255, 0.12)) } },
                  }}
                >
                  <Stack gapPx={1} style={{ layout: { minWidth: px(0), flexGrow: 1 } }}>
                    <Text
                      size={13}
                      weight={600}
                      style={{ typography: { color: INK_PRIMARY, truncate: true } }}
                    >
                      {item.name}
                    </Text>
                    <Text size={11} style={{ typography: { color: INK_MUTED, truncate: true } }}>
                      {[item.region, item.country].filter(Boolean).join(', ')}
                    </Text>
                  </Stack>
                  <KgxIcon name="plus" size={14} color={rgba(124, 218, 255)} />
                </Pressable>
              ))}
            </Stack>
          )}
        </Box>
      )}

      <Box
        onLayout={(m) => {
          if (m.height > 0) setListViewportHeight(Math.round(m.height));
        }}
        style={{ layout: { flexGrow: 1, minHeight: px(0), width: pct(100), display: 'flex' } }}
      >
        <ScrollView
          scrollRef={listScrollRef}
          onScroll={() => setListScrollTop(readScrollTop(listScrollRef.current))}
          style={{ layout: { flexGrow: 1, minHeight: px(0), width: pct(100) } }}
          hideScrollBar
        >
          <Box
            dataKind="weather-sidebar-virtual"
            dataAttrs={{
              'data-total': String(totalCount),
              'data-rendered': String(visibleLocations.length),
            }}
            style={{ layout: { position: 'relative', width: pct(100), height: px(totalHeight) } }}
          >
            {visibleLocations.map((loc, offset) => {
              const index = startIdx + offset;
              const snap = state.snapshots[loc.id];
              const selected = loc.id === state.selectedId;
              const today = snap?.daily[0];
              const solar = snap
                ? computeSolarArc(
                    snap.localIsoTime,
                    today?.sunrise ?? '2026-12-24T07:30',
                    today?.sunset ?? '2026-12-24T17:00',
                    loc.latitude,
                  )
                : null;
              const miniScene =
                snap && solar ? resolveLiveScene(snap.current, solar.elevationDeg) : 'rain';
              const desc = snap
                ? localize(describeWmo(snap.current.weatherCode).short)
                : t('Loading');
              const localClock = snap
                ? formatLocalTimeFromOffset(Date.now(), snap.utcOffsetSeconds, system.is24HourTime)
                : '';

              return (
                <Box
                  key={loc.id}
                  dataKind="weather-sidebar-card"
                  style={{
                    layout: {
                      position: 'absolute',
                      inset: {
                        left: px(0),
                        right: px(0),
                        top: px(LIST_TOP_PAD + index * CARD_STRIDE),
                      },
                      height: px(CARD_HEIGHT),
                      overflow: 'hidden',
                    },
                    corners: corners(14, 'superellipse', 1.35),
                    material: skyGradientMaterial(miniScene),
                    border: {
                      width: selected ? 1.5 : 0.75,
                      style: 'solid',
                      color: selected ? rgba(255, 255, 255, 0.78) : rgba(255, 255, 255, 0.18),
                    },
                  }}
                >
                  <WeatherMiniSky
                    scene={miniScene}
                    windSpeed={snap?.current.windSpeed ?? 12}
                    seed={index}
                  />

                  <Pressable
                    ariaLabel={`${localize(loc.name)}, ${snap ? formatTemp(snap.current.temperature, state.unit) : ''}`}
                    ariaSelected={selected}
                    onActivate={() => session.selectLocation(loc.id)}
                    style={{
                      layout: {
                        position: 'relative',
                        zIndex: 1,
                        width: pct(100),
                        height: pct(100),
                        padding: insets(9, 12),
                        display: 'flex',
                        direction: 'column',
                        justifyContent: 'between',
                      },
                      corners: corners(14, 'superellipse', 1.35),
                      material: new SolidMaterial(rgba(6, 12, 22, 0.18)),
                      border: { width: 0, style: 'none', color: transparentColor },
                      cursor: 'pointer',
                    }}
                  >
                    <Row
                      justify="between"
                      align="start"
                      gapPx={6}
                      style={{ layout: { width: pct(100) } }}
                    >
                      <Stack gapPx={1} style={{ layout: { minWidth: px(0), flexGrow: 1 } }}>
                        <Row align="center" gapPx={4}>
                          {loc.isHome && <KgxIcon name="home" size={11} color={INK_PRIMARY} />}
                          <Text
                            size={14}
                            weight={700}
                            style={{ typography: { color: INK_PRIMARY, truncate: true } }}
                          >
                            {localize(loc.name)}
                          </Text>
                        </Row>
                        <Text
                          size={10.5}
                          style={{ typography: { color: INK_SECONDARY, tabularNums: true } }}
                        >
                          {localClock}
                        </Text>
                      </Stack>
                      {snap && (
                        <Text
                          size={26}
                          weight={400}
                          style={{
                            typography: { color: INK_PRIMARY, lineHeight: 1, tabularNums: true },
                          }}
                        >
                          {formatTemp(snap.current.temperature, state.unit)}
                        </Text>
                      )}
                    </Row>

                    <Row
                      justify="between"
                      align="center"
                      gapPx={6}
                      style={{
                        layout: {
                          width: pct(100),
                          padding: insets(
                            0,
                            state.locations.length > 1 && !loc.isHome ? 22 : 0,
                            0,
                            0,
                          ),
                        },
                      }}
                    >
                      <Row align="center" gapPx={5}>
                        {snap && (
                          <WeatherSymbol
                            kind={glyphForWmo(snap.current.weatherCode, snap.current.isDay)}
                            size={16}
                          />
                        )}
                        <Text
                          size={11.5}
                          weight={500}
                          style={{ typography: { color: INK_SECONDARY } }}
                        >
                          {desc}
                        </Text>
                      </Row>
                      {today && (
                        <Text
                          size={11}
                          weight={500}
                          style={{ typography: { color: INK_SECONDARY, tabularNums: true } }}
                        >
                          {t('H:{high} L:{low}', {
                            high: formatTemp(today.tempMax, state.unit),
                            low: formatTemp(today.tempMin, state.unit),
                          })}
                        </Text>
                      )}
                    </Row>
                  </Pressable>

                  {state.locations.length > 1 && !loc.isHome && (
                    <Button
                      size="sm"
                      variant="ghost"
                      isIconOnly
                      aria-label={t('Remove {name}', { name: localize(loc.name) })}
                      onPress={() => session.removeLocation(loc.id)}
                      style={{
                        layout: {
                          position: 'absolute',
                          inset: { right: px(6), bottom: px(6) },
                          width: px(20),
                          height: px(20),
                          padding: insets(0),
                          zIndex: 2,
                        },
                        typography: { color: INK_MUTED },
                      }}
                    >
                      <KgxIcon name="close" size={11} color={INK_MUTED} />
                    </Button>
                  )}
                </Box>
              );
            })}
          </Box>
        </ScrollView>
      </Box>
    </Box>
  );
});
