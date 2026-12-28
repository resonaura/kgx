/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { corners, insets, px, rgba, SolidMaterial } from '@kgx/ir';
import { Box, Text } from '@kgx/ui';
import type { Moment } from '../model/derive.js';
import type { Formats } from '../model/formats.js';
import { topOf } from '../model/graph.js';
import type { MonitorSession } from '../session.js';
import {
  drawSeries,
  Graph,
  loadSeries,
  SYSTEM_COLOR,
  useMoments,
  USER_COLOR,
  type Series,
} from './graph.js';
import { useFormats } from './words.js';

const SLOTS = 30;
/** Of the size of the icon. */
const EDGE = 0.17;
const GROUND = rgba(12, 16, 24, 0.96);
const INK = rgba(255, 255, 255, 0.94);

const rates = (moments: readonly Moment[], of: 'disk' | 'network') => ({
  into: moments.map((one) => one[of].inBytes ?? 0),
  out: moments.map((one) => one[of].outBytes ?? 0),
});

function Rate({
  moment,
  of,
  formats,
  size,
}: {
  readonly moment: Moment | undefined;
  readonly of: 'disk' | 'network';
  readonly formats: Formats;
  readonly size: number;
}) {
  const traffic = moment?.[of];
  return (
    <>
      {[
        ['↓', traffic?.inBytes ?? 0],
        ['↑', traffic?.outBytes ?? 0],
      ].map(([sign, value]) => (
        <Text
          key={sign}
          style={{
            typography: {
              size: size * 0.1,
              weight: 600,
              lineHeight: 1.15,
              color: INK,
              tabularNums: true,
              truncate: true,
            },
          }}
        >
          {`${sign} ${formats.bytes(Number(value))}`}
        </Text>
      ))}
    </>
  );
}

/** The icon of the monitor while it runs, when the person wants to see the machine in the dock. */
export const LiveIcon = React.memo(function LiveIcon({
  session,
  size,
}: {
  readonly session: MonitorSession;
  readonly size: number;
}): React.ReactElement | null {
  const { icon } = React.useSyncExternalStore(
    session.kept.subscribe,
    session.kept.state,
    session.kept.state,
  );
  const runs = React.useSyncExternalStore(
    session.runs.subscribe,
    session.runs.state,
    session.runs.state,
  );
  const formats = useFormats();
  const moments = useMoments(session);
  const on = runs && icon !== 'icon';
  React.useEffect(() => (on ? session.watch() : undefined), [on, session]);
  if (!on) return null;
  const inner = size * (1 - 2 * EDGE);
  const last = moments.at(-1);
  const traffic = icon === 'network' || icon === 'disk';
  const { into, out } = traffic ? rates(moments, icon) : { into: [], out: [] };
  const series: readonly Series[] = traffic
    ? [
        { values: into, color: USER_COLOR },
        { values: out, color: SYSTEM_COLOR },
      ]
    : loadSeries(icon === 'cpu-usage' && last ? [last, last] : moments);
  const top = traffic ? topOf([...into, ...out].slice(-2 * SLOTS), 10_000) : 1;
  return (
    <Box
      dataKind="monitor-live-icon"
      style={{
        layout: {
          position: 'absolute',
          inset: insets(size * 0.1),
          padding: insets(size * (EDGE - 0.1)),
          display: 'flex',
          direction: 'column',
          justifyContent: 'center',
          gap: px(size * 0.03),
          overflow: 'hidden',
        },
        corners: corners(size * 0.18),
        material: new SolidMaterial(GROUND),
      }}
    >
      {traffic && <Rate moment={last} of={icon} formats={formats} size={size} />}
      <Graph
        width={inner}
        height={traffic ? inner * 0.5 : inner}
        slots={icon === 'cpu-usage' ? 2 : SLOTS}
        label=""
        draw={(frame) => drawSeries(series, top, frame)}
      />
    </Box>
  );
});
