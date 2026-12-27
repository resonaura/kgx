/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { colorToken, insets, pct, px, rgba, SolidMaterial } from '@kgx/ir';
import { useClock } from '@kgx/shell';
import { Stack, Text } from '@kgx/ui';
import * as React from 'react';
import { computeMoonInfo } from '../../programs/weather/astro.js';
import type { WidgetConfig, WidgetProvider, WidgetRenderContext } from '../sdk/types.js';
import { WidgetLink } from '../view/controls.js';
import { CLOCK_FACES, ClockDial, type ClockFaceId, type ZoneClockState } from './clock-dials.js';
import { DigitalClock } from './clock-digital.js';
import { resolveDialSpec } from './clock-faces.js';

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

function zoneClockAt(date: Date, timezone: string): ZoneClockState {
  const ms = date.getMilliseconds();
  try {
    const opts: Intl.DateTimeFormatOptions = {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
      ...(timezone !== 'local' ? { timeZone: timezone } : {}),
    };
    const parts = new Intl.DateTimeFormat('en-GB', opts).formatToParts(date);
    const read = (type: string): number =>
      Number.parseInt(parts.find((p) => p.type === type)?.value ?? '0', 10) || 0;
    const year = read('year');
    const month = read('month');
    const day = read('day');
    const hour = read('hour') % 24;
    const minute = read('minute');
    const second = read('second');
    const digital = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
    const wallMs = hour * 3_600_000 + minute * 60_000 + second * 1_000 + ms;

    let offsetLabel = 'Today';
    if (timezone !== 'local') {
      const targetWallUtc = Date.UTC(year, month - 1, day, hour, minute);
      const localWallUtc = Date.UTC(
        date.getFullYear(),
        date.getMonth(),
        date.getDate(),
        date.getHours(),
        date.getMinutes(),
      );
      const diffHours = Math.round((targetWallUtc - localWallUtc) / 3_600_000);
      const sign = diffHours >= 0 ? '+' : '';
      offsetLabel = diffHours === 0 ? 'Today' : `${sign}${diffHours}HRS`;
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
      offsetLabel,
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
      offsetLabel: 'Today',
    };
  }
}

function ClockWidgetView({
  context,
}: {
  readonly context: WidgetRenderContext<ClockEntryData, ClockWidgetConfig>;
}): React.ReactElement {
  const now = useClock();
  const mono = context.renderingMode === 'monochrome';
  const primaryTz = context.config.timezone || 'local';
  const face = normalizeFace(context.config.face);
  const primary = zoneClockAt(now, primaryTz);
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
        label={`Open Clock (${primaryMeta.city} ${primary.digital})`}
        style={{
          layout: {
            width: pct(100),
            height: pct(100),
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          },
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

  const others = WORLD_CITIES.filter((tz) => tz !== primaryTz).slice(0, 3);
  const cities = [primaryTz, ...others];

  return (
    <WidgetLink
      context={context}
      label={`Open World Clock (${primaryMeta.city})`}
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
        material: outerMaterial,
      }}
    >
      {cities.map((tz) => {
        const t = zoneClockAt(now, tz);
        const meta = cityMetaOf(tz);
        return (
          <Stack
            key={tz}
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
                timezone={tz}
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
                {meta.city}
              </Text>
              <Text
                size={10.5}
                weight={500}
                style={{ typography: { color: subInk, tabularNums: true, align: 'center' } }}
              >
                {face === 'digital'
                  ? t.offsetLabel
                  : context.config.showDigital
                    ? t.digital
                    : t.offsetLabel}
              </Text>
              <Text
                size={9.5}
                weight={500}
                style={{ typography: { color: subInk, tabularNums: true, align: 'center' } }}
              >
                {face !== 'digital' && context.config.showDigital
                  ? t.offsetLabel
                  : t.isDay
                    ? 'Day'
                    : 'Night'}
              </Text>
            </Stack>
          </Stack>
        );
      })}
    </WidgetLink>
  );
}

/** Reference built-in Clock widget with analog and digital faces and live sweep. */
export function createClockWidgetProvider(): WidgetProvider<ClockEntryData, ClockWidgetConfig> {
  return {
    manifest: {
      id: 'com.kazumigx.yuzuos.clock.world',
      appId: 'clock',
      appName: 'Clock',
      displayName: 'World Clock',
      description:
        'Circular and full-squircle dials, digital time, live moonphase and sweeping seconds.',
      supportedFamilies: ['small', 'medium'],
      edgeToEdge: true,
      refreshPolicy: { intervalSeconds: 60, pushEnabled: false, throttleWhenHidden: true },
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
    placeholder: () => ({ generatedAt: Date.now() }),
    getTimeline: ({ now }) => ({
      entries: [{ date: now, data: { generatedAt: now } }],
      policy: 'after',
      reloadAfter: now + 60_000,
    }),
    render: (context) => <ClockWidgetView context={context} />,
  };
}
