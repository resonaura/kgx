/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import {
  Box,
  Button,
  LabeledContent,
  Row,
  Section,
  SegmentedControl,
  Stack,
  Text,
  Toggle,
} from '@kgx/ui';
import type { BatteryPoint, BatteryPort } from '../core/ports.js';
import { useLocalize, useTranslation } from '../locale/i18n.js';
import {
  formatSystemDate,
  formatSystemNumber,
  formatSystemTime,
  useSystemTimeLocale,
} from '../locale/system.js';
import { usePort } from '../view/context.js';

const HOUR = 3_600_000;
const SPANS = {
  day: { step: HOUR / 2, bars: 48, labels: 4 },
  days: { step: 4 * HOUR, bars: 60, labels: 5 },
} as const;
type Span = keyof typeof SPANS;
const HEIGHT = 120;
/** The battery itself measures anew about this often. */
const AGAIN_MS = 60_000;

export interface Bar {
  /** When it begins. */
  readonly at: number;
  readonly level: number | null;
  readonly charging: boolean;
}

/** How full the battery was at the end of each step. What was measured holds until the next time. */
export function barsOf(
  points: readonly BatteryPoint[],
  until: number,
  step: number,
  count: number,
): readonly Bar[] {
  const first = until - step * count;
  let next = 0;
  let level: number | null = null;
  let charging = false;
  return Array.from({ length: count }, (_, index) => {
    const at = first + step * index;
    let charged = charging;
    for (let point = points[next]; point && point.at <= at + step; point = points[next]) {
      ({ level, charging } = point);
      charged ||= charging;
      next += 1;
    }
    return { at, level, charging: level !== null && charged };
  });
}

function Levels({ points, span }: { points: readonly BatteryPoint[]; span: Span }) {
  const system = useSystemTimeLocale();
  const t = useTranslation();
  const { step, bars, labels } = SPANS[span];
  const now = Date.now();
  // The last bar is the half hour, or the part of the day, that runs now.
  const all = barsOf(points, Math.ceil(now / step) * step, step, bars);
  const every = bars / labels;
  const line = (part: number) => (
    <Box
      key={part}
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px(0), right: px(36), top: px(HEIGHT * (1 - part)) },
          height: px(1),
        },
        material: new SolidMaterial(colorToken('separator')),
      }}
    />
  );
  return (
    <Stack gapPx={4}>
      <Box
        role="img"
        ariaLabel={t('Battery Level')}
        dataKind="battery-levels"
        style={{ layout: { position: 'relative', height: px(HEIGHT + 1), width: pct(100) } }}
      >
        {[0, 0.5, 1].map(line)}
        {[0, 0.5, 1].map((part) => (
          <Box
            key={part}
            style={{
              layout: {
                position: 'absolute',
                inset: { right: px(0), top: px(Math.max(0, HEIGHT * (1 - part) - 7)) },
              },
            }}
          >
            <Text size={10} tone="secondary">
              {formatSystemNumber(system, part, { style: 'percent' })}
            </Text>
          </Box>
        ))}
        <Row
          gapPx={span === 'day' ? 2 : 1.5}
          align="end"
          style={{ layout: { height: px(HEIGHT), margin: insets(0, 36, 0, 0) } }}
        >
          {all.map(({ at, level, charging }) => (
            <Box
              key={at}
              style={{
                layout: {
                  flexGrow: 1,
                  width: px(0),
                  height: px(level === null ? 0 : Math.max(2, (level / 100) * HEIGHT)),
                },
                corners: corners(2, 'round'),
                material: new SolidMaterial(
                  charging
                    ? colorToken('hueGreen')
                    : level !== null && level <= 20
                      ? colorToken('critical')
                      : colorToken('hueGreen', 0.55),
                ),
              }}
            />
          ))}
        </Row>
      </Box>
      <Row style={{ layout: { margin: insets(0, 36, 0, 0) } }}>
        {Array.from({ length: labels }, (_, index) => {
          const at = new Date(all[index * every]?.at ?? now);
          return (
            <Box key={index} style={{ layout: { flexGrow: 1, width: px(0) } }}>
              <Text size={10} tone="secondary">
                {span === 'day'
                  ? formatSystemTime(system, at)
                  : formatSystemDate(system, at, { weekday: 'short', day: 'numeric' })}
              </Text>
            </Box>
          );
        })}
      </Row>
    </Stack>
  );
}

function useHistory(port: BatteryPort, span: Span): readonly BatteryPoint[] | null {
  const [points, show] = React.useState<readonly BatteryPoint[] | null>(null);
  const { level, charging } = usePort(port);
  React.useEffect(() => {
    const { step, bars } = SPANS[span];
    let over = false;
    const read = (): void =>
      void port
        .history?.((step * bars) / 1000)
        .then((found) => {
          if (!over) show(found);
        })
        // Without its past there is still what the battery says now.
        .catch(() => {
          if (!over) show([]);
        });
    read();
    const timer = setInterval(read, AGAIN_MS);
    return () => {
      over = true;
      clearInterval(timer);
    };
  }, [port, span, level, charging]);
  return points;
}

function Value({ label, children }: { label: string; children: string }) {
  return (
    <LabeledContent label={label}>
      <Text size={13} tone="secondary">
        {children}
      </Text>
    </LabeledContent>
  );
}

/** All that is known of the battery. What a battery does not tell is left out. */
function NoBattery() {
  const t = useTranslation();
  return (
    <Section>
      <Text size={13} tone="secondary">
        {t('This computer has no battery.')}
      </Text>
    </Section>
  );
}

function Battery({ port }: { readonly port: BatteryPort }): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const system = useSystemTimeLocale();
  const battery = usePort(port);
  const [span, look] = React.useState<Span>('day');
  const [open, more] = React.useState(false);
  const points = useHistory(port, span);
  const percent = (value: number): string =>
    formatSystemNumber(system, value / 100, { style: 'percent' });
  if (!battery.available) return <NoBattery />;
  const { charging, plugged, level, lowPower, condition, health, cycles, watts, minutes } = battery;
  const state = charging ? 'charging' : level >= 100 ? 'charged' : 'notCharging';
  const left =
    battery.detail ??
    (minutes === undefined
      ? undefined
      : `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`);
  return (
    <>
      <Section>
        <Value label={t('battery')}>{percent(level)}</Value>
        <Value label={t('powerSource')}>{t(plugged ? 'powerAdapter' : 'battery')}</Value>
        {plugged && <Value label={t('powerState')}>{t(state)}</Value>}
        {left !== undefined && <Value label={t('Time Remaining')}>{localize(left)}</Value>}
        {watts !== undefined && (
          <Value label={t(charging ? 'Charging Power' : 'Power Use')}>
            {formatSystemNumber(system, watts, {
              style: 'unit',
              unit: 'watt',
              maximumFractionDigits: 1,
            })}
          </Value>
        )}
      </Section>
      {(lowPower !== undefined || condition !== undefined) && (
        <Section
          footer={
            lowPower === undefined
              ? undefined
              : t(
                  'Low Power Mode uses less energy, so the battery lasts longer and the computer runs quieter.',
                )
          }
        >
          {lowPower !== undefined && (
            <Toggle label={t('lowPower')} isOn={lowPower} onIsOnChange={port.setLowPower} />
          )}
          {condition !== undefined && (
            <LabeledContent label={t('health')}>
              <Row gapPx={8}>
                <Text size={13} tone="secondary">
                  {localize(condition)}
                </Text>
                <Button size="sm" onClick={() => more(!open)}>
                  {t(open ? 'Hide Details' : 'Show Details')}
                </Button>
              </Row>
            </LabeledContent>
          )}
          {open && health !== undefined && (
            <Value label={t('Maximum Capacity')}>{percent(health)}</Value>
          )}
          {open && cycles !== undefined && (
            <Value label={t('Cycle Count')}>{formatSystemNumber(system, cycles)}</Value>
          )}
        </Section>
      )}
      {port.history && (
        <Section header={t('history')}>
          <Row justify="center">
            <SegmentedControl<Span>
              aria-label={t('history')}
              size="sm"
              value={span}
              items={[
                { value: 'day', label: t('Last 24 Hours') },
                { value: 'days', label: t('Last 10 Days') },
              ]}
              onChange={look}
            />
          </Row>
          {points === null || points.length > 0 ? (
            <Levels points={points ?? []} span={span} />
          ) : (
            <Text size={12} tone="secondary">
              {t('Nothing was measured in this time.')}
            </Text>
          )}
        </Section>
      )}
    </>
  );
}

/** `null` is a computer that has none. */
export const BatteryPage = ({ port }: { readonly port: BatteryPort | null }) =>
  port ? <Battery port={port} /> : <NoBattery />;
