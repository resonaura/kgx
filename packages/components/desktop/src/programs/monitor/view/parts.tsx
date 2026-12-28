/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { Box, Button, Row, ScrollView, Stack, Text } from '@kgx/ui';
import { useTranslation, type Message } from '../../../locale/i18n.js';
import type { ProgramWindow } from '../../host.js';
import { HEADER } from '../../tools.js';
import type { Moment } from '../model/derive.js';
import type { Frame } from '../model/graph.js';
import type { MonitorPart, MonitorSession } from '../session.js';
import { drawSeries, Graph, loadSeries, SYSTEM_COLOR, useMoments, USER_COLOR } from './graph.js';
import { PartFrame } from './frame.js';
import { ProcessInspector } from './inspector.js';

const EDGE = 14;

/** How large the window of a part is at first. */
export const partSize = (
  part: MonitorPart,
): { readonly width: number; readonly height: number; readonly title: Message | null } => {
  switch (part.kind) {
    case 'cpu-usage':
      return { width: 260, height: 220, title: 'CPU Usage' };
    case 'cpu-history':
      return { width: 460, height: 360, title: 'CPU History' };
    case 'gpu-history':
      return { width: 420, height: 220, title: 'GPU History' };
    case 'inspector':
      return { width: 460, height: 500, title: null };
    case 'report':
      return { width: 560, height: 460, title: null };
  }
};

/** Two parts of the monitor show the same thing, so that one window is enough for both. */
export const samePart = (a: MonitorPart, b: MonitorPart): boolean =>
  a.kind === b.kind &&
  (a.kind !== 'inspector' || (b.kind === 'inspector' && a.pid === b.pid)) &&
  (a.kind !== 'report' || (b.kind === 'report' && a.title === b.title));

/** A bar for each core, as high as it is busy now. */
function Cores({ moment, height }: { readonly moment: Moment; readonly height: number }) {
  const t = useTranslation();
  return (
    <Row gapPx={5} align="end" style={{ layout: { padding: insets(0, EDGE), height: px(height) } }}>
      {moment.cores.map(({ user, system }, index) => (
        <Box
          key={index}
          role="img"
          ariaLabel={`${t('Core {number}', { number: index + 1 })}: ${Math.round((user + system) * 100)}%`}
          style={{
            layout: {
              display: 'flex',
              direction: 'column',
              justifyContent: 'end',
              flexGrow: 1,
              minWidth: px(3),
              height: px(height),
              overflow: 'hidden',
            },
            corners: corners(4),
            material: new SolidMaterial(colorToken('textPrimary', 0.07)),
          }}
        >
          <Box
            style={{
              layout: { height: px(Math.round(user * height)), flexShrink: 0 },
              material: new SolidMaterial(colorToken(USER_COLOR)),
            }}
          />
          <Box
            style={{
              layout: { height: px(Math.round(system * height)), flexShrink: 0 },
              material: new SolidMaterial(colorToken(SYSTEM_COLOR)),
            }}
          />
        </Box>
      ))}
    </Row>
  );
}

const CoreHistory = React.memo(function CoreHistory({
  moments,
  core,
  width,
  height,
}: {
  readonly moments: readonly Moment[];
  readonly core: number;
  readonly width: number;
  readonly height: number;
}) {
  const t = useTranslation();
  const draw = React.useCallback(
    (frame: Frame) =>
      drawSeries(
        loadSeries(moments.map(({ cores }) => cores[core] ?? { user: 0, system: 0 })),
        1,
        frame,
      ),
    [moments, core],
  );
  return (
    <Graph
      width={width}
      height={height}
      label={t('Core {number}', { number: core + 1 })}
      draw={draw}
    />
  );
});

function GpuHistory({
  moments,
  names,
  width,
  height,
}: {
  readonly moments: readonly Moment[];
  readonly names: readonly string[];
  readonly width: number;
  readonly height: number;
}) {
  const t = useTranslation();
  if (names.length === 0) {
    return (
      <Text size={12.5} tone="secondary" style={{ layout: { padding: insets(0, EDGE) } }}>
        {t('No graphics processor tells how busy it is.')}
      </Text>
    );
  }
  const each = Math.max(30, Math.floor(height / names.length) - 24);
  return (
    <Stack gapPx={8} style={{ layout: { padding: insets(0, EDGE) } }}>
      {names.map((name, index) => (
        <Stack key={`${index}-${name}`} gapPx={4}>
          <Text size={11} tone="secondary">
            {name}
          </Text>
          <Graph
            width={width}
            height={each}
            label={name}
            draw={(frame) =>
              drawSeries(
                [{ values: moments.map(({ gpus }) => gpus[index] ?? 0), color: 'hueTeal' }],
                1,
                frame,
              )
            }
          />
        </Stack>
      ))}
    </Stack>
  );
}

function Graphs({
  window,
  session,
  kind,
}: {
  readonly window: ProgramWindow;
  readonly session: MonitorSession;
  readonly kind: 'cpu-usage' | 'cpu-history' | 'gpu-history';
}) {
  const t = useTranslation();
  React.useEffect(session.watch, [session]);
  const moments = useMoments(session);
  const size = partSize({ kind });
  const width = (window.width > 0 ? window.width : size.width) - 2 * EDGE;
  const height = (window.height > 0 ? window.height : size.height) - HEADER - EDGE;
  const last = moments.at(-1);
  const title = t(size.title ?? 'CPU Usage');
  if (!last) {
    return (
      <PartFrame window={window} title={title}>
        <Text size={12.5} tone="secondary" style={{ layout: { padding: insets(0, EDGE) } }}>
          {t('Reading the system…')}
        </Text>
      </PartFrame>
    );
  }
  const across = Math.max(1, Math.min(last.cores.length, Math.floor(width / 150)));
  const down = Math.ceil(last.cores.length / across);
  const gap = 8;
  return (
    <PartFrame window={window} title={title}>
      {kind === 'cpu-usage' && <Cores moment={last} height={height} />}
      {kind === 'gpu-history' && (
        <GpuHistory
          moments={moments}
          names={session.now.state()?.reading.gpus.map(({ name }) => name) ?? []}
          width={width}
          height={height}
        />
      )}
      {kind === 'cpu-history' && (
        <Box
          style={{
            layout: {
              display: 'flex',
              direction: 'row',
              wrap: 'wrap',
              gap: px(gap),
              padding: insets(0, EDGE),
              width: pct(100),
            },
          }}
        >
          {last.cores.map((_, core) => (
            <CoreHistory
              key={core}
              moments={moments}
              core={core}
              width={Math.floor((width - gap * (across - 1)) / across)}
              height={Math.max(28, Math.floor((height - gap * (down - 1)) / down))}
            />
          ))}
        </Box>
      )}
    </PartFrame>
  );
}

function ReportWindow({
  window,
  session,
  title,
  text,
}: {
  readonly window: ProgramWindow;
  readonly session: MonitorSession;
  readonly title: string;
  readonly text: string;
}) {
  const t = useTranslation();
  return (
    <PartFrame window={window} title={title}>
      <ScrollView
        style={{
          layout: { flexGrow: 1, flexShrink: 1, minHeight: px(0), margin: insets(0, EDGE) },
          corners: corners(10),
          material: new SolidMaterial(colorToken('textPrimary', 0.04)),
        }}
      >
        <Text
          size={11.5}
          semantic="p"
          style={{
            layout: { padding: insets(12, 14) },
            typography: { fontFamily: 'mono', whiteSpace: 'pre-wrap' },
          }}
        >
          {text}
        </Text>
      </ScrollView>
      <Row justify="end" style={{ layout: { padding: insets(12, EDGE), flexShrink: 0 } }}>
        <Button size="sm" onClick={() => session.host.copy(text)}>
          {t('Copy')}
        </Button>
      </Row>
    </PartFrame>
  );
}

/** What is in a window beside the main one. */
export function MonitorPartWindow({
  window,
  session,
  part,
}: {
  readonly window: ProgramWindow;
  readonly session: MonitorSession;
  readonly part: MonitorPart;
}): React.ReactElement {
  switch (part.kind) {
    case 'inspector':
      return (
        <ProcessInspector
          window={window}
          session={session}
          pid={part.pid}
          page={part.page}
          title={part.title}
        />
      );
    case 'report':
      return <ReportWindow window={window} session={session} title={part.title} text={part.text} />;
    default:
      return <Graphs window={window} session={session} kind={part.kind} />;
  }
}
