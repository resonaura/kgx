/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { colorToken, corners, insets, pct, px, rgba, SolidMaterial } from '@kgx/ir';
import { useSystemTimeLocale, useSystemNow, formatSystemTime } from '../../locale/system.js';
import type { TimeLocale } from '../../locale/state.js';
import { Row, Stack, Text } from '@kgx/ui';
import * as React from 'react';
import { readZoneParts, WORLD_CITIES as CLOCK_WORLD_CITIES } from '../../programs/clock/cities.js';
import type { ClockSession } from '../../programs/clock/index.js';
import { WorldDayNightMap } from '../../programs/clock/world-map.js';
import type { WorldCityEntry } from '../../programs/clock/types.js';
import { computeMoonInfo } from '../../programs/weather/astro.js';
import {
  WIDGET_CORNER_RADIUS,
  type WidgetConfig,
  type WidgetProvider,
  type WidgetRenderContext,
} from '../sdk/types.js';
import { WidgetLink } from '../view/controls.js';
import { CLOCK_FACES, ClockDial, type ClockFaceId, type ZoneClockState } from './clock-dials.js';
import { DigitalClock } from './clock-digital.js';
import { resolveDialSpec } from './clock-faces.js';
import { useLocalize, useTranslation } from '../../locale/i18n.js';

export type { ClockFaceId } from './clock-dials.js';

export interface ClockWidgetConfig extends WidgetConfig {
  readonly timezone: string;
  readonly face: ClockFaceId;
  readonly showSeconds: boolean;
  readonly showDigital: boolean;
}

interface ClockEntryData {
  readonly generatedAt: number;
}

const TIMEZONES = [
  { value: 'local', label: 'Local Time', city: 'Local', code: 'LOC' },
  {
    value: 'America/Los_Angeles',
    label: 'San Francisco (PST/PDT)',
    city: 'San Francisco',
    code: 'SFO',
  },
  { value: 'Asia/Tokyo', label: 'Tokyo (JST)', city: 'Tokyo', code: 'TYO' },
  { value: 'Europe/London', label: 'London (GMT/BST)', city: 'London', code: 'LON' },
  { value: 'America/New_York', label: 'New York (EST/EDT)', city: 'New York', code: 'NYC' },
  { value: 'Europe/Kyiv', label: 'Kyiv (EET/EEST)', city: 'Kyiv', code: 'KYV' },
  { value: 'Europe/Berlin', label: 'Berlin (CET/CEST)', city: 'Berlin', code: 'BER' },
  { value: 'Australia/Sydney', label: 'Sydney (AEST)', city: 'Sydney', code: 'SYD' },
] as const;

const WORLD_CITIES = [
  'America/Los_Angeles',
  'Asia/Tokyo',
  'Europe/London',
  'America/New_York',
] as const;

const VALID_FACES = new Set<string>(CLOCK_FACES.map((f) => f.value));
const normalizeFace = (raw: string | undefined): ClockFaceId =>
  raw && VALID_FACES.has(raw) ? (raw as ClockFaceId) : 'classic';

function cityMetaOf(tz: string): { readonly city: string; readonly code: string } {
  const found = TIMEZONES.find((t) => t.value === tz);
  if (found) return { city: found.city, code: found.code };
  const part = tz.split('/').at(-1)?.replaceAll('_', ' ') ?? 'Local';
  return { city: part, code: part.slice(0, 3).toUpperCase() };
}

const NOOP_SUB = (): (() => void) => () => undefined;
const READ_NULL = (): null => null;

function zoneClockAt(date: Date, timezone: string, system: TimeLocale): ZoneClockState {
  const ms = date.getMilliseconds();
  try {
    const zone = timezone === 'local' ? system.timeZone : timezone;
    const { year, month, day, hour, minute, second } = readZoneParts(date, zone);
    const digital = formatSystemTime(system, date, { zone, period: false });
    const wallMs = hour * 3_600_000 + minute * 60_000 + second * 1_000 + ms;

    let offsetHours = 0;
    if (timezone !== 'local') {
      const targetWallUtc = Date.UTC(year, month - 1, day, hour, minute);
      const local = readZoneParts(date, system.timeZone);
      const localWallUtc = Date.UTC(
        local.year,
        local.month - 1,
        local.day,
        local.hour,
        local.minute,
      );
      offsetHours = Math.round((targetWallUtc - localWallUtc) / 3_600_000);
    }

    return {
      hour,
      minute,
      second,
      ms,
      wallMs,
      dayOfMonth: day || date.getDate(),
      digital,
      isDay: hour >= 6 && hour < 18,
      offsetHours,
    };
  } catch {
    const hour = date.getHours();
    const minute = date.getMinutes();
    const second = date.getSeconds();
    return {
      hour,
      minute,
      second,
      ms,
      wallMs: hour * 3_600_000 + minute * 60_000 + second * 1_000 + ms,
      dayOfMonth: date.getDate(),
      digital: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
      isDay: hour >= 6 && hour < 18,
      offsetHours: 0,
    };
  }
}

const ClockWidgetView = React.memo(function ClockWidgetView({
  context,
  clock,
}: {
  readonly context: WidgetRenderContext<ClockEntryData, ClockWidgetConfig>;
  readonly clock?: ClockSession;
}): React.ReactElement {
  const translate = useTranslation();
  const offsetText = (hours: number) =>
    hours === 0
      ? translate('Today')
      : translate('{hours}HRS', { hours: `${hours > 0 ? '+' : ''}${hours}` });
  const localize = useLocalize();
  const now = useSystemNow();
  const system = useSystemTimeLocale();
  const readClock = React.useCallback(() => clock?.state.state() ?? null, [clock]);
  const clockState = React.useSyncExternalStore(
    clock ? clock.state.subscribe : NOOP_SUB,
    clock ? readClock : READ_NULL,
    clock ? readClock : READ_NULL,
  );
  const mono = context.renderingMode === 'monochrome';
  const primaryTz = context.config.timezone || 'local';
  const face = normalizeFace(context.config.face);
  const primary = zoneClockAt(now, primaryTz, system);
  const primaryMeta = cityMetaOf(primaryTz);
  const moon = React.useMemo(() => computeMoonInfo(now), [now]);
  const primarySpec = resolveDialSpec(face === 'digital' ? 'mac-iii' : face, {
    isDay: primary.isDay,
    hour: primary.hour,
    dark: context.dark,
    mono,
    compact: false,
  });

  const isSquircle = primarySpec.shape === 'squircle';
  const darkCard = context.dark || (face !== 'digital' && primarySpec.darkCard);
  const outerMaterial = mono
    ? new SolidMaterial(rgba(0, 0, 0, 0))
    : new SolidMaterial(darkCard ? rgba(20, 21, 24, 0.28) : rgba(242, 242, 247, 0.4));

  const labelInk = mono
    ? colorToken('textPrimary')
    : darkCard
      ? rgba(255, 255, 255, 0.94)
      : rgba(20, 20, 22, 0.94);
  const subInk = mono
    ? colorToken('textSecondary')
    : darkCard
      ? rgba(255, 255, 255, 0.56)
      : rgba(60, 60, 67, 0.62);

  if (context.family === 'small') {
    const isNc = context.surface === 'notificationCenter';
    const smallSize = isSquircle ? (isNc ? 166 : 170) : isNc ? 146 : 150;
    return (
      <WidgetLink
        context={context}
        label={translate('Open Clock ({city} {time})', {
          city: localize(primaryMeta.city),
          time: primary.digital,
        })}
        style={{
          layout: {
            width: pct(100),
            height: pct(100),
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          },
          corners: corners(WIDGET_CORNER_RADIUS, 'superellipse', 1.6),
          material: isSquircle ? new SolidMaterial(rgba(0, 0, 0, 0)) : outerMaterial,
        }}
      >
        {face === 'digital' ? (
          <DigitalClock
            size={isNc ? 166 : 170}
            digital={primary.digital}
            code={primaryTz === 'local' ? undefined : primaryMeta.code}
            isDay={primaryTz === 'local' ? true : primary.isDay}
            mono={mono}
            dark={context.dark}
            showSeconds={context.config.showSeconds}
          />
        ) : (
          <ClockDial
            face={face}
            timezone={primaryTz}
            time={primary}
            moon={moon}
            size={smallSize}
            showSeconds={context.config.showSeconds}
            compact={false}
            code={primaryMeta.code}
            digital={context.config.showDigital ? primary.digital : undefined}
            dark={context.dark}
            mono={mono}
          />
        )}
      </WidgetLink>
    );
  }

  // Prefer user's live World Clock cities from the Clock app, falling back to built-in presets.
  const appCities = clockState?.cities ?? [];
  const cityEntries: WorldCityEntry[] = [];
  if (primaryTz !== 'local') {
    const picked =
      appCities.find((c) => c.timezone === primaryTz) ??
      CLOCK_WORLD_CITIES.find((c) => c.timezone === primaryTz);
    if (picked) cityEntries.push(picked);
  }
  for (const c of appCities) {
    if (cityEntries.length >= 4) break;
    if (!cityEntries.some((existing) => existing.id === c.id)) cityEntries.push(c);
  }
  for (const tz of WORLD_CITIES) {
    if (cityEntries.length >= 4) break;
    if (cityEntries.some((existing) => existing.timezone === tz)) continue;
    const found = CLOCK_WORLD_CITIES.find((c) => c.timezone === tz);
    if (found) cityEntries.push(found);
  }
  const displayCities: readonly WorldCityEntry[] =
    cityEntries.length > 0
      ? cityEntries.slice(0, 4)
      : [primaryTz, ...WORLD_CITIES.filter((tz) => tz !== primaryTz).slice(0, 3)]
          .map((tz) => CLOCK_WORLD_CITIES.find((c) => c.timezone === tz))
          .filter((c): c is WorldCityEntry => c !== undefined);

  const use24Hour = system.is24HourTime;

  if (context.family === 'large') {
    return (
      <WidgetLink
        context={context}
        label={translate('Open World Clock')}
        style={{
          layout: {
            width: pct(100),
            height: pct(100),
            padding: insets(14),
            display: 'flex',
            direction: 'column',
            justifyContent: 'between',
            gap: px(12),
          },
          corners: corners(WIDGET_CORNER_RADIUS, 'superellipse', 1.6),
          material: outerMaterial,
        }}
      >
        <WorldDayNightMap
          cities={displayCities}
          now={now}
          use24Hour={use24Hour}
          width={336}
          height={152}
          compact
          mono={mono}
        />
        <Row
          align="center"
          justify="between"
          gapPx={6}
          style={{ layout: { width: pct(100), flexGrow: 1 } }}
        >
          {displayCities.map((entry) => {
            const t = zoneClockAt(now, entry.timezone, system);
            return (
              <Stack
                key={entry.id}
                gapPx={5}
                align="center"
                justify="center"
                style={{ layout: { flexGrow: 1, minWidth: px(0) } }}
              >
                <ClockDial
                  face={face === 'digital' ? 'classic' : face}
                  timezone={entry.timezone}
                  time={t}
                  moon={moon}
                  size={72}
                  showSeconds={context.config.showSeconds}
                  compact
                  dark={context.dark}
                  mono={mono}
                />
                <Stack gapPx={1} align="center" style={{ layout: { width: pct(100) } }}>
                  <Text
                    size={12}
                    weight={600}
                    style={{ typography: { color: labelInk, truncate: true, align: 'center' } }}
                  >
                    {localize(entry.name)}
                  </Text>
                  <Text
                    size={11}
                    weight={500}
                    style={{ typography: { color: labelInk, tabularNums: true, align: 'center' } }}
                  >
                    {t.digital}
                  </Text>
                  <Text
                    size={9.5}
                    weight={500}
                    style={{ typography: { color: subInk, tabularNums: true, align: 'center' } }}
                  >
                    {offsetText(t.offsetHours)}
                  </Text>
                </Stack>
              </Stack>
            );
          })}
        </Row>
      </WidgetLink>
    );
  }

  return (
    <WidgetLink
      context={context}
      label={translate('Open World Clock ({city})', { city: localize(primaryMeta.city) })}
      style={{
        layout: {
          width: pct(100),
          height: pct(100),
          padding: insets(14, 12),
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          justifyContent: 'between',
          gap: px(6),
        },
        corners: corners(WIDGET_CORNER_RADIUS, 'superellipse', 1.6),
        material: outerMaterial,
      }}
    >
      {displayCities.map((entry) => {
        const t = zoneClockAt(now, entry.timezone, system);
        return (
          <Stack
            key={entry.id}
            gapPx={6}
            align="center"
            justify="center"
            style={{ layout: { flexGrow: 1, minWidth: px(0) } }}
          >
            {face === 'digital' ? (
              <Text
                size={22}
                weight={600}
                style={{ typography: { color: labelInk, tabularNums: true, align: 'center' } }}
              >
                {t.digital}
              </Text>
            ) : (
              <ClockDial
                face={face}
                timezone={entry.timezone}
                time={t}
                moon={moon}
                size={74}
                showSeconds={context.config.showSeconds}
                compact
                dark={context.dark}
                mono={mono}
              />
            )}
            <Stack gapPx={1} align="center" style={{ layout: { width: pct(100) } }}>
              <Text
                size={12}
                weight={600}
                style={{ typography: { color: labelInk, truncate: true, align: 'center' } }}
              >
                {localize(entry.name)}
              </Text>
              <Text
                size={10.5}
                weight={500}
                style={{ typography: { color: subInk, tabularNums: true, align: 'center' } }}
              >
                {face === 'digital'
                  ? offsetText(t.offsetHours)
                  : context.config.showDigital
                    ? t.digital
                    : t.offsetHours}
              </Text>
              <Text
                size={9.5}
                weight={500}
                style={{ typography: { color: subInk, tabularNums: true, align: 'center' } }}
              >
                {face !== 'digital' && context.config.showDigital
                  ? offsetText(t.offsetHours)
                  : t.isDay
                    ? translate('Day')
                    : translate('Night')}
              </Text>
            </Stack>
          </Stack>
        );
      })}
    </WidgetLink>
  );
});

/** Reference built-in Clock widget supporting City (small), World (medium), and Map + World (large). */
export function createClockWidgetProvider(
  clock?: ClockSession,
): WidgetProvider<ClockEntryData, ClockWidgetConfig> {
  return {
    manifest: {
      id: 'com.kazumigx.yuzuos.clock.world',
      appId: 'clock',
      appName: 'Clock',
      displayName: 'World Clock',
      description:
        'City clock, 4-city world clocks, live day/night map, moonphase, and sweeping seconds.',
      supportedFamilies: ['small', 'medium', 'large'],
      edgeToEdge: true,
      refreshPolicy: { intervalSeconds: 60, pushEnabled: true, throttleWhenHidden: true },
      configurationSchema: {
        fields: [
          {
            key: 'face',
            label: 'Dial Style',
            type: 'select',
            defaultValue: 'classic',
            options: CLOCK_FACES.map(({ value, label }) => ({ value, label })),
          },
          {
            key: 'timezone',
            label: 'City / Timezone',
            type: 'select',
            defaultValue: 'local',
            options: TIMEZONES.map(({ value, label }) => ({ value, label })),
          },
          {
            key: 'showSeconds',
            label: 'Sweep Second Hand',
            type: 'boolean',
            defaultValue: true,
          },
          {
            key: 'showDigital',
            label: 'Show Digital Time',
            type: 'boolean',
            defaultValue: false,
          },
        ],
      },
    },
    placeholder: () => ({ generatedAt: 0 }),
    getTimeline: ({ now }) => ({
      entries: [{ date: now, data: { generatedAt: now } }],
      policy: 'never',
    }),
    render: (context) => <ClockWidgetView context={context} clock={clock} />,
  };
}
