/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { insets, parseColorInput, pct, rgba } from '@kgx/ir';
import { Row, Stack, Text } from '@kgx/ui';
import { useTranslation, type Message } from '../../locale/i18n.js';
import type { Moment } from '../../programs/monitor/model/derive.js';
import type { MonitorSession } from '../../programs/monitor/session.js';
import {
  drawPressure,
  drawSeries,
  Graph,
  loadSeries,
  useMoments,
  type Drawn,
} from '../../programs/monitor/view/graph.js';
import { useFormats } from '../../programs/monitor/view/words.js';
import type { Frame } from '../../programs/monitor/model/graph.js';
import type { WidgetProvider, WidgetRenderContext } from '../sdk/types.js';
import { WidgetLink } from '../view/controls.js';

export const MONITOR_WIDGET = 'com.kazumigx.yuzuos.monitor.usage';
const SLOTS = 40;
const LINK = 'yuzu://monitor/';

/** For the gallery, where nothing is read. */
const SAMPLE: readonly Moment[] = Array.from({ length: SLOTS }, (_, index) => {
  const wave = 0.5 + Math.sin(index / 3) * 0.28 + Math.sin(index / 1.3) * 0.12;
  const none = { inBytes: 0, outBytes: 0, inCount: 0, outCount: 0 };
  return {
    at: index,
    user: wave * 0.5,
    system: wave * 0.2,
    cores: [],
    pressure: 0.32 + Math.sin(index / 9) * 0.05,
    energy: 0,
    gpus: [],
    disk: none,
    network: none,
  };
});

function Meter({
  context,
  tab,
  title,
  value,
  width,
  height,
  draw,
}: {
  readonly context: WidgetRenderContext;
  readonly tab: 'cpu' | 'memory';
  readonly title: Message;
  readonly value: string;
  readonly width: number;
  readonly height: number;
  readonly draw: (frame: Frame) => readonly Drawn[];
}) {
  const t = useTranslation();
  const plain = context.dark ? rgba(255, 255, 255) : rgba(0, 0, 0);
  const ink =
    context.renderingMode === 'monochrome' ? parseColorInput(context.tintColor, plain) : plain;
  return (
    <WidgetLink context={context} uri={`${LINK}${tab}`} label={`${t(title)}: ${value}`}>
      <Stack gapPx={4}>
        <Text size={12} weight={600} style={{ typography: { color: ink }, opacity: 0.7 }}>
          {t(title)}
        </Text>
        <Text size={26} weight={600} style={{ typography: { color: ink, tabularNums: true } }}>
          {value}
        </Text>
        <Graph width={width} height={height} slots={SLOTS} label={t(title)} draw={draw} />
      </Stack>
    </WidgetLink>
  );
}

function UsageWidget({
  context,
  session,
}: {
  readonly context: WidgetRenderContext;
  readonly session: MonitorSession | undefined;
}) {
  const live = context.surface === 'gallery' ? undefined : session;
  return live ? (
    <Live context={context} session={live} />
  ) : (
    <Usage context={context} moments={SAMPLE} />
  );
}

function Live({
  context,
  session,
}: {
  readonly context: WidgetRenderContext;
  readonly session: MonitorSession;
}) {
  React.useEffect(session.watch, [session]);
  return <Usage context={context} moments={useMoments(session)} />;
}

function Usage({
  context,
  moments,
}: {
  readonly context: WidgetRenderContext;
  readonly moments: readonly Moment[];
}) {
  const { percent } = useFormats();
  const last = moments.at(-1);
  const mono = context.renderingMode === 'monochrome';
  const plain = (drawn: readonly Drawn[]): readonly Drawn[] =>
    mono ? drawn.map((one) => ({ ...one, color: 'textPrimary' as const })) : drawn;
  const pressure = moments.map((one) => one.pressure);
  return (
    <Row
      gapPx={16}
      align="center"
      justify="center"
      style={{ layout: { width: pct(100), height: pct(100), padding: insets(14) } }}
    >
      <Meter
        context={context}
        tab="cpu"
        title="CPU"
        value={percent(last ? (last.user + last.system) * 100 : null, 0)}
        width={142}
        height={72}
        draw={(frame) => plain(drawSeries(loadSeries(moments), 1, frame))}
      />
      {context.family === 'medium' && (
        <Meter
          context={context}
          tab="memory"
          title="Memory"
          value={percent(last ? last.pressure * 100 : null, 0)}
          width={164}
          height={72}
          draw={(frame) => plain(drawPressure(pressure, frame))}
        />
      )}
    </Row>
  );
}

/** How busy the machine is, read only while the widget is in sight. */
export const createMonitorWidgetProvider = (session?: MonitorSession): WidgetProvider<null> => ({
  manifest: {
    id: MONITOR_WIDGET,
    appId: 'monitor',
    appName: 'Activity Monitor',
    displayName: 'System Load',
    description: 'How busy the processor is, and how much the memory is under pressure.',
    supportedFamilies: ['small', 'medium'],
    refreshPolicy: { intervalSeconds: 0, throttleWhenHidden: true },
  },
  placeholder: () => null,
  getTimeline: ({ now }) => ({ entries: [{ date: now, data: null }], policy: 'never' }),
  render: (context) => <UsageWidget context={context} session={session} />,
});
