/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { corners, pct, px } from '@kgx/ir';
import { MockDesktop } from '@kgx/desktop/mocks';
import { Box, Link, Row, SegmentedControl, Stack, useKgxUi } from '@kgx/ui';

const HEIGHT = 620;
type Screens = '1' | '2';

/** The shell of YuzuOS over a system that is not there, to try all of it. */
export function DesktopStory(): React.ReactElement {
  const { theme } = useKgxUi();
  const [width, setWidth] = React.useState(0);
  const [count, setCount] = React.useState<Screens>('1');
  const [dark] = React.useState(theme.mode === 'dark');
  const screens = React.useMemo(() => {
    const first = count === '2' ? Math.round(width * 0.58) : width;
    const main = { id: 'main', frame: { x: 0, y: 0, width: first, height: HEIGHT }, scale: 2 };
    const rest = { x: first + 8, y: 0, width: width - first - 8, height: 520 };
    return count === '2' ? [main, { id: 'side', frame: rest, scale: 2 }] : [main];
  }, [width, count]);
  return (
    <Stack gapPx={12}>
      <Row justify="between" align="center">
        <SegmentedControl<Screens>
          size="sm"
          aria-label="Screens"
          items={[
            { label: 'One Screen', value: '1' },
            { label: 'Two Screens', value: '2' },
          ]}
          value={count}
          onChange={setCount}
        />
        <Link href="/desktop.html" target="_blank">
          Open on a Whole Page
        </Link>
      </Row>
      <Box
        onLayout={(size) => setWidth(Math.round(size.width))}
        style={{
          layout: {
            position: 'relative',
            width: pct(100),
            height: px(HEIGHT),
            overflow: 'hidden',
          },
          corners: corners(14, 'round'),
        }}
      >
        {width > 0 && <MockDesktop screens={screens} wishes={{ dark }} />}
      </Box>
    </Stack>
  );
}
