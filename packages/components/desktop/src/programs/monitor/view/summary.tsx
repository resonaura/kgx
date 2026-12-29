/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, insets, px, SolidMaterial } from '@kgx/ir';
import { Box, Row, SegmentedControl, Stack, Text } from '@kgx/ui';
import { useTranslation, type Message } from '../../../locale/i18n.js';
import type { Tab } from '../model/columns.js';
import type { Derived, Moment } from '../model/derive.js';
import { NOTHING, type Formats } from '../model/formats.js';
import { topOf } from '../model/graph.js';
import type { PageStat, Traffic } from '../model/types.js';
import type { MonitorSession } from '../session.js';
import {
  drawPressure,
  drawSeries,
  Graph,
  loadSeries,
  SYSTEM_COLOR,
  useMoments,
  USER_COLOR,
  type ColorToken,
} from './graph.js';
import { Rule } from './rule.js';
import { useFormats } from './words.js';

export const SUMMARY = 124;
const SIDE = 218;
const GAP = 16;

interface Fact {
  readonly label: Message;
  readonly value: string;
  readonly color?: ColorToken;
}

function Facts({ facts }: { readonly facts: readonly Fact[] }) {
  const t = useTranslation();
  return (
    <Stack gapPx={3} style={{ layout: { width: px(SIDE), flexShrink: 0 } }}>
      {facts.map(({ label, value, color }) => (
        <Row key={label} justify="between" gapPx={8}>
          <Text size={11.5} tone="secondary" style={{ typography: { truncate: true } }}>
            {t(label)}
          </Text>
          <Text
            size={11.5}
            weight={500}
            style={{
              layout: { flexShrink: 0 },
              typography: { tabularNums: true, ...(color ? { color: colorToken(color) } : {}) },
            }}
          >
            {value}
          </Text>
        </Row>
      ))}
    </Stack>
  );
}

const LOADS: Readonly<Record<NonNullable<PageStat['load']>, Message>> = {
  nominal: 'loadLight',
  fair: 'loadMedium',
  serious: 'loadHigh',
  critical: 'Overloaded',
};

interface TabFacts {
  readonly left: readonly Fact[];
  readonly right: readonly Fact[];
}

function trafficFacts(
  all: Traffic,
  rate: Traffic,
  formats: Formats,
  words: readonly [Message, Message, Message, Message, Message, Message, Message, Message],
): TabFacts {
  const { number, bytes } = formats;
  return {
    left: [
      { label: words[0], value: number(all.inCount) },
      { label: words[1], value: number(all.outCount) },
      { label: words[2], value: number(rate.inCount), color: USER_COLOR },
      { label: words[3], value: number(rate.outCount), color: SYSTEM_COLOR },
    ],
    right: [
      { label: words[4], value: bytes(all.inBytes) },
      { label: words[5], value: bytes(all.outBytes) },
      { label: words[6], value: bytes(rate.inBytes), color: USER_COLOR },
      { label: words[7], value: bytes(rate.outBytes), color: SYSTEM_COLOR },
    ],
  };
}

export function factsOf(
  tab: Tab,
  { reading, rows, moment }: Derived,
  formats: Formats,
  t: (key: Message) => string,
): TabFacts {
  const { bytes, number, percent } = formats;
  const { memory, power } = reading;
  const threads = number(rows.reduce((sum, row) => sum + (row.threads ?? 0), 0));
  switch (tab) {
    case 'cpu':
      if (reading.page) {
        const { load, cores } = reading.page;
        return {
          left: [
            { label: 'Main Thread', value: percent(moment.user * 100, 2), color: USER_COLOR },
            { label: 'Idle', value: percent((1 - moment.user) * 100, 2) },
            { label: 'Computer Load', value: load === null ? NOTHING : t(LOADS[load]) },
          ],
          right: [
            { label: 'Threads', value: threads },
            { label: 'Processes', value: number(rows.length) },
            { label: 'Processor Cores', value: number(cores) },
          ],
        };
      }
      return {
        left: [
          { label: 'System', value: percent(moment.system * 100, 2), color: SYSTEM_COLOR },
          { label: 'User', value: percent(moment.user * 100, 2), color: USER_COLOR },
          { label: 'Idle', value: percent((1 - moment.system - moment.user) * 100, 2) },
        ],
        right: [
          { label: 'Threads', value: threads },
          { label: 'Processes', value: number(rows.length) },
        ],
      };
    case 'memory':
      if (reading.page) {
        return {
          left: [
            { label: 'Memory Limit', value: bytes(memory.total) },
            { label: 'Memory Used', value: bytes(memory.used) },
          ],
          right: [{ label: 'App Memory', value: bytes(memory.app) }],
        };
      }
      return {
        left: [
          { label: 'Physical Memory', value: bytes(memory.total) },
          { label: 'Memory Used', value: bytes(memory.used) },
          { label: 'Cached Files', value: bytes(memory.cached) },
          { label: 'Swap Used', value: bytes(memory.swapUsed) },
        ],
        right: [
          { label: 'App Memory', value: bytes(memory.app) },
          { label: 'Wired Memory', value: bytes(memory.wired) },
          { label: 'Compressed', value: bytes(memory.compressed) },
        ],
      };
    case 'energy':
      return {
        left: [
          {
            label: 'Power Source',
            value:
              power.source === null
                ? NOTHING
                : t(power.source === 'ac' ? 'Power Adapter' : 'Battery'),
          },
          { label: 'Power Draw', value: formats.watts(power.watts) },
        ],
        right:
          power.charge === null
            ? []
            : [
                { label: 'Remaining Charge', value: percent(power.charge, 0) },
                {
                  label: power.charging ? 'Time Until Full' : 'Time Remaining',
                  value: formats.span(power.minutes),
                },
              ],
      };
    case 'disk':
      return trafficFacts(reading.disk, moment.disk, formats, [
        'Reads in',
        'Writes out',
        'Reads in/sec',
        'Writes out/sec',
        'Data read',
        'Data written',
        'Data read/sec',
        'Data written/sec',
      ]);
    case 'network':
      return trafficFacts(reading.network, moment.network, formats, [
        reading.page ? 'Answers in' : 'Packets in',
        reading.page ? 'Requests out' : 'Packets out',
        reading.page ? 'Answers in/sec' : 'Packets in/sec',
        reading.page ? 'Requests out/sec' : 'Packets out/sec',
        'Data received',
        'Data sent',
        'Data received/sec',
        'Data sent/sec',
      ]);
  }
}

const both = (moments: readonly Moment[], of: 'disk' | 'network', bytes: boolean) => ({
  into: moments.map((one) => (bytes ? one[of].inBytes : one[of].inCount) ?? 0),
  out: moments.map((one) => (bytes ? one[of].outBytes : one[of].outCount) ?? 0),
});

function TabGraph({
  session,
  tab,
  width,
}: {
  readonly session: MonitorSession;
  readonly tab: Tab;
  readonly width: number;
}) {
  const t = useTranslation();
  const moments = useMoments(session);
  const kept = React.useSyncExternalStore(
    session.kept.subscribe,
    session.kept.state,
    session.kept.state,
  );
  const bytes = tab === 'disk' ? kept.diskBytes : kept.networkBytes;
  const draw = React.useCallback(
    (frame: Parameters<typeof drawPressure>[1]) => {
      if (tab === 'cpu') return drawSeries(loadSeries(moments), 1, frame);
      if (tab === 'memory') {
        return drawPressure(
          moments.map(({ pressure }) => pressure),
          frame,
        );
      }
      if (tab === 'energy') {
        const values = moments.map(({ energy }) => energy);
        return drawSeries([{ values, color: 'hueOrange' }], topOf(values, 50), frame);
      }
      const { into, out } = both(moments, tab, bytes);
      return drawSeries(
        [
          { values: into, color: USER_COLOR },
          { values: out, color: SYSTEM_COLOR },
        ],
        topOf([...into, ...out], bytes ? 10_000 : 10),
        frame,
      );
    },
    [moments, tab, bytes],
  );
  const choice = tab === 'disk' || tab === 'network';
  const paged = session.now.state()?.reading.page !== undefined;
  const title: Message =
    tab === 'cpu'
      ? paged
        ? 'MAIN THREAD LOAD'
        : 'CPU LOAD'
      : tab === 'memory'
        ? paged
          ? 'MEMORY OF THE PAGE'
          : 'MEMORY PRESSURE'
        : 'ENERGY IMPACT';
  return (
    <Stack gapPx={6} align="center" style={{ layout: { width: px(width), flexShrink: 0 } }}>
      {choice ? (
        <SegmentedControl
          aria-label={t('What the graph shows')}
          size="sm"
          value={bytes ? 'data' : 'count'}
          items={[
            { value: 'count', label: t(tab === 'disk' ? 'IO' : paged ? 'Requests' : 'Packets') },
            { value: 'data', label: t('Data') },
          ]}
          onChange={(next) =>
            session.keep(
              tab === 'disk' ? { diskBytes: next === 'data' } : { networkBytes: next === 'data' },
            )
          }
        />
      ) : (
        <Text size={10} weight={600} tone="secondary">
          {t(title)}
        </Text>
      )}
      <Graph
        width={width}
        height={choice ? 58 : 74}
        label={t(choice ? 'What the graph shows' : title)}
        draw={draw}
      />
    </Stack>
  );
}

/** What the whole machine does, below the processes. */
export function Summary({
  session,
  derived,
  tab,
  width,
}: {
  readonly session: MonitorSession;
  readonly derived: Derived;
  readonly tab: Tab;
  readonly width: number;
}) {
  const t = useTranslation();
  const formats = useFormats();
  const { left, right } = factsOf(tab, derived, formats, t);
  // A narrow window has no room for both sides.
  const sides = width >= 2 * (SIDE + GAP) + 200 ? 2 : 1;
  const graph = Math.max(120, Math.floor(width - sides * (SIDE + GAP) - 2 * GAP));
  return (
    <Box
      dataKind="monitor-summary"
      style={{
        layout: {
          position: 'relative',
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          gap: px(GAP),
          height: px(SUMMARY),
          padding: insets(0, GAP),
          flexShrink: 0,
          overflow: 'hidden',
        },
        material: new SolidMaterial(colorToken('textPrimary', 0.03)),
      }}
    >
      <Rule at="top" />
      <Facts facts={sides === 1 ? [...left, ...right].slice(0, 5) : left} />
      <TabGraph session={session} tab={tab} width={graph} />
      {sides === 2 && <Facts facts={right} />}
    </Box>
  );
}
