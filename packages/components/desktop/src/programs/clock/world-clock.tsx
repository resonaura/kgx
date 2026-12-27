/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { useClock } from '@kgx/shell';
import {
  Box,
  Button,
  Card,
  CloseButton,
  ContentUnavailableView,
  Pressable,
  Row,
  ScrollView,
  SearchField,
  Stack,
  Text,
  useKgxUi,
} from '@kgx/ui';
import { ClockDial } from '../../widgets/builtin/clock-dials.js';
import { computeMoonInfo } from '../weather/astro.js';
import { Ask } from '../ask.js';
import { searchWorldCities, zoneTimeInfo } from './cities.js';
import type { ClockSession } from './session.js';
import type { WorldCityEntry } from './types.js';
import { WORLD_MAP_ASPECT } from './world-map-data.js';
import { WorldDayNightMap } from './world-map.js';

function CityCard({
  city,
  now,
  use24Hour,
  dark,
  moon,
  dragging,
  dropTarget,
  onRemove,
  onDragStart,
  onDragHover,
}: {
  readonly city: WorldCityEntry;
  readonly now: Date;
  readonly use24Hour: boolean;
  readonly dark: boolean;
  readonly moon: ReturnType<typeof computeMoonInfo>;
  readonly dragging: boolean;
  readonly dropTarget: boolean;
  readonly onRemove: () => void;
  readonly onDragStart: () => void;
  readonly onDragHover: () => void;
}): React.ReactElement {
  const [hovered, setHovered] = React.useState(false);
  const info = zoneTimeInfo(now, city.timezone, use24Hour);

  return (
    <Card
      variant="plain"
      radiusPx={18}
      paddingPx={14}
      dataKind="clock-city-card"
      onPointerEnter={() => {
        setHovered(true);
        onDragHover();
      }}
      onPointerLeave={() => setHovered(false)}
      onPointerDown={onDragStart}
      style={{
        layout: {
          position: 'relative',
          display: 'flex',
          direction: 'column',
          alignItems: 'center',
          gap: px(10),
          minWidth: px(0),
        },
        opacity: dragging ? 0.55 : 1,
        border: {
          width: dropTarget ? 2 : 1,
          style: 'solid',
          color: dropTarget ? colorToken('accent') : colorToken('border'),
        },
        cursor: 'pointer',
      }}
    >
      {hovered && (
        <Box style={{ layout: { position: 'absolute', inset: { top: px(8), left: px(8) } } }}>
          <CloseButton size="sm" aria-label={`Remove ${city.name}`} onPress={onRemove} />
        </Box>
      )}

      {city.isLocal && (
        <Box
          style={{
            layout: {
              position: 'absolute',
              inset: { top: px(10), right: px(10) },
              padding: insets(2, 7),
            },
            corners: corners(99, 'round'),
            material: new SolidMaterial(colorToken('accent', 0.16)),
          }}
        >
          <Text size={10} weight={600} tone="accent">
            Local
          </Text>
        </Box>
      )}

      <Box style={{ layout: { padding: insets(6, 0, 2, 0) }, pointerEvents: 'none' }}>
        <ClockDial
          face="classic"
          timezone={city.timezone}
          time={{
            hour: info.hour,
            minute: info.minute,
            second: info.second,
            ms: info.ms,
            wallMs: info.wallMs,
            dayOfMonth: info.dayOfMonth,
            digital: info.digital,
            isDay: info.isDay,
            offsetLabel: info.shortOffset,
          }}
          moon={moon}
          size={110}
          showSeconds
          compact={false}
          dark={dark}
          mono={false}
        />
      </Box>

      <Stack gapPx={2} align="center" style={{ layout: { width: pct(100) } }}>
        <Text
          size={11.5}
          weight={500}
          tone="secondary"
          style={{ typography: { tabularNums: true, truncate: true, align: 'center' } }}
        >
          {info.relativeLabel}
        </Text>
        <Text size={15} weight={600} style={{ typography: { truncate: true, align: 'center' } }}>
          {city.name}
        </Text>
        <Row align="end" justify="center" gapPx={3}>
          <Text size={20} weight={400} style={{ typography: { tabularNums: true } }}>
            {info.digital}
          </Text>
          {info.period !== '' && (
            <Text
              size={12}
              weight={500}
              tone="secondary"
              style={{ layout: { padding: insets(0, 0, 2, 0) } }}
            >
              {info.period}
            </Text>
          )}
        </Row>
      </Stack>
    </Card>
  );
}

/** Searchable city picker modal using the curated IANA world cities catalog. */
export function AddCityModal({
  session,
  windowHeight,
}: {
  readonly session: ClockSession;
  readonly windowHeight: number;
}): React.ReactElement {
  const [query, setQuery] = React.useState('');
  const now = useClock();
  const state = React.useSyncExternalStore(
    session.state.subscribe,
    session.state.state,
    session.state.state,
  );
  const existing = React.useMemo(() => new Set(state.cities.map((c) => c.id)), [state.cities]);
  const matches = React.useMemo(
    () => searchWorldCities(query, now, existing),
    [query, now, existing],
  );

  const pickFirst = (): void => {
    const first = matches[0];
    if (first) session.addCity(first);
  };

  return (
    <Ask
      title="Choose a City"
      confirm="Add"
      width={440}
      within={windowHeight}
      disabled={matches.length === 0}
      onConfirm={pickFirst}
      onClose={() => session.setModal(null)}
    >
      <Stack gapPx={10}>
        <SearchField
          autoFocus
          aria-label="Search cities, countries, or UTC offsets"
          placeholder="Search city, country, or UTC offset…"
          value={query}
          onChange={setQuery}
        />
        <ScrollView
          orientation="vertical"
          style={{ layout: { maxHeight: px(Math.max(180, windowHeight - 310)), width: pct(100) } }}
        >
          <Stack gapPx={2}>
            {matches.length === 0 ? (
              <Box style={{ layout: { padding: insets(24, 12) } }}>
                <Text tone="secondary" size={13} style={{ typography: { align: 'center' } }}>
                  No matching cities found.
                </Text>
              </Box>
            ) : (
              matches.slice(0, 60).map((city) => {
                const info = zoneTimeInfo(now, city.timezone, state.use24Hour);
                const timeText = info.period ? `${info.digital} ${info.period}` : info.digital;
                return (
                  <Pressable
                    key={city.id}
                    ariaLabel={`Add ${city.name}, ${city.country}`}
                    onActivate={() => session.addCity(city)}
                    style={{
                      layout: {
                        display: 'flex',
                        direction: 'row',
                        alignItems: 'center',
                        justifyContent: 'between',
                        padding: insets(9, 12),
                        width: pct(100),
                      },
                      corners: corners(10, 'round'),
                      states: {
                        hover: { material: new SolidMaterial(colorToken('selectionHighlight')) },
                      },
                    }}
                  >
                    <Stack gapPx={1} style={{ layout: { minWidth: px(0), flexGrow: 1 } }}>
                      <Text size={13.5} weight={600} style={{ typography: { truncate: true } }}>
                        {city.name}
                      </Text>
                      <Text size={11.5} tone="secondary" style={{ typography: { truncate: true } }}>
                        {`${city.country} · ${city.utcLabel}`}
                      </Text>
                    </Stack>
                    <Text
                      size={13}
                      weight={500}
                      tone="secondary"
                      style={{
                        layout: { flexShrink: 0 },
                        typography: { tabularNums: true },
                      }}
                    >
                      {timeText}
                    </Text>
                  </Pressable>
                );
              })
            )}
          </Stack>
        </ScrollView>
      </Stack>
    </Ask>
  );
}

/** World Clock tab: accurate Natural Earth solar day/night map + reorderable city clock grid. */
export function WorldClockTab({
  session,
  windowWidth,
}: {
  readonly session: ClockSession;
  readonly windowWidth: number;
}): React.ReactElement {
  const { theme } = useKgxUi();
  const dark = theme.mode === 'dark';
  const now = useClock();
  const moon = React.useMemo(() => computeMoonInfo(now), [now]);
  const state = React.useSyncExternalStore(
    session.state.subscribe,
    session.state.state,
    session.state.state,
  );

  const [dragFrom, setDragFrom] = React.useState<number | null>(null);
  const [dragOver, setDragOver] = React.useState<number | null>(null);

  React.useEffect(() => {
    if (dragFrom === null || typeof window === 'undefined') return undefined;
    const finish = (): void => {
      if (dragFrom !== null && dragOver !== null && dragFrom !== dragOver) {
        session.moveCity(dragFrom, dragOver);
      }
      setDragFrom(null);
      setDragOver(null);
    };
    window.addEventListener('pointerup', finish);
    return () => window.removeEventListener('pointerup', finish);
  }, [dragFrom, dragOver, session]);

  const mapWidth = Math.max(320, Math.round(windowWidth - 40));
  const mapHeight = Math.max(180, Math.min(302, Math.round(mapWidth / WORLD_MAP_ASPECT)));
  const columns = windowWidth < 620 ? 2 : windowWidth < 880 ? 3 : 4;

  return (
    <ScrollView orientation="vertical" style={{ layout: { flexGrow: 1, width: pct(100) } }}>
      <Stack gapPx={18} style={{ layout: { padding: insets(12, 20, 24, 20), width: pct(100) } }}>
        <WorldDayNightMap
          cities={state.cities}
          now={now}
          use24Hour={state.use24Hour}
          width={mapWidth}
          height={mapHeight}
        />

        {state.cities.length === 0 ? (
          <ContentUnavailableView
            title="No World Clocks"
            systemImage="globe"
            description="Add cities to compare local times and track day and night around the globe."
            actions={
              <Button variant="primary" onClick={() => session.setModal({ kind: 'add-city' })}>
                Add City
              </Button>
            }
          />
        ) : (
          <Box
            dataKind="clock-city-grid"
            style={{
              layout: {
                display: 'grid',
                gridColumns: columns,
                gap: px(14),
                width: pct(100),
              },
            }}
          >
            {state.cities.map((city, idx) => (
              <CityCard
                key={city.id}
                city={city}
                now={now}
                use24Hour={state.use24Hour}
                dark={dark}
                moon={moon}
                dragging={dragFrom === idx}
                dropTarget={dragFrom !== null && dragOver === idx && dragFrom !== idx}
                onRemove={() => session.removeCity(city.id)}
                onDragStart={() => {
                  setDragFrom(idx);
                  setDragOver(idx);
                }}
                onDragHover={() => {
                  if (dragFrom !== null) setDragOver(idx);
                }}
              />
            ))}
          </Box>
        )}
      </Stack>
    </ScrollView>
  );
}
