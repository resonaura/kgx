/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { setTimeout as delay } from 'node:timers/promises';
import * as React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { createTestRoot, hasNativeTestRenderer } from '@kgx/react/testing';
import { pct, px, type LengthValue } from '@kgx/ir';
import { Box, KgxUiProvider, SegmentedControl, Text } from '@kgx/ui';
import { KGX_CONTENT_HOST } from '../../src/index.js';

type TestRoot = ReturnType<typeof createTestRoot>;
const native = process.platform === 'darwin' && hasNativeTestRenderer;
let root: TestRoot | undefined;
afterEach(() => root?.unmount());

const themed = (children: React.ReactNode) => (
  <KgxUiProvider mode="dark" contentHost={KGX_CONTENT_HOST}>
    {children}
  </KgxUiProvider>
);
const boundsOf = ({ renderer }: TestRoot, name: string) => {
  const element = renderer.findByTestId(name);
  const bounds = element && renderer.getElementBounds(element.id);
  if (!element || !bounds) throw new Error(`no ${name}`);
  return { id: element.id, ...bounds };
};

describe.skipIf(!native)('a scrolling box on the KGX engine', () => {
  it('takes a share of its parent once', () => {
    root = createTestRoot({ width: 400, height: 500 });
    const box = (id: string, maxHeight: LengthValue) => (
      <Box style={{ layout: { width: px(100), height: px(500), direction: 'column' } }}>
        <Box id={id} style={{ layout: { maxHeight, overflowY: 'scroll', width: px(100) } }}>
          <Box style={{ layout: { height: px(900), flexShrink: 0 } }} />
        </Box>
      </Box>
    );
    root.render(
      themed(
        <Box style={{ layout: { display: 'flex', direction: 'row' } }}>
          {box('share', pct(50))}
          {box('pixels', px(250))}
        </Box>,
      ),
    );
    root.renderer.flush();
    expect(boundsOf(root, 'share').height).toBe(250);
    expect(boundsOf(root, 'pixels').height).toBe(250);
  });

  it('is replayed while nothing changes, and follows the wheel without React', async () => {
    root = createTestRoot({ width: 400, height: 300 });
    const { renderer } = root;
    renderer.setIncrementalRendering(true);
    root.render(
      themed(
        <Box style={{ layout: { width: px(300), height: px(200), overflowY: 'scroll' } }}>
          {Array.from({ length: 200 }, (_, index) => (
            <Text key={index}>{`${index}`}</Text>
          ))}
        </Box>,
      ),
    );
    await delay(300);
    for (let frame = 0; frame < 3; frame += 1) renderer.flush();
    renderer.resetPerfMetrics();
    renderer.flush();
    const still = renderer.getPerfMetrics();
    expect(still.replayedElements).toBeGreaterThan(still.builtElements);

    // React shows the bar and gives the engine its thumb; after that only the engine works.
    renderer.dispatchScrollWheel(100, 100, 0, -200);
    await delay(50);
    renderer.resetPerfMetrics();
    for (let step = 0; step < 80; step += 1) renderer.dispatchScrollWheel(100, 100, 0, -8);
    expect(renderer.getPerfMetrics().applyBatchCount).toBe(0);
  });

  it('has a bar as long as there is something to scroll', async () => {
    root = createTestRoot({ width: 400, height: 300 });
    const { renderer, render } = root;
    const list = (count: number) =>
      themed(
        <Box style={{ layout: { width: px(300), height: px(200), overflowY: 'scroll' } }}>
          {Array.from({ length: count }, (_, index) => (
            <Text key={index}>{`${index}`}</Text>
          ))}
        </Box>,
      );
    const settle = async () => {
      renderer.flush();
      await delay(50);
      renderer.dispatchNativeEvents();
      renderer.flush();
    };
    const bars = () => JSON.stringify(renderer.toJSON()).split('"scrollbar"').length - 1;
    for (const [count, bar] of [
      [2, 0],
      [80, 1],
      [2, 0],
    ] as const) {
      render(list(count));
      await settle();
      expect(bars(), `${count} rows`).toBe(bar);
    }
  });
});

it.skipIf(!native)(
  'segments that share a bar stay the same when one is chosen',
  async () => {
    const words = 'Now Playing|Speakers & TV|Multiroom & Surround|Bluetooth|Intercom|Hub Receivers';
    const items = words
      .split('|')
      .map((label, index) => ({ label, value: `${index}`, testId: `segment-${index}` }));
    let chosen = '0';
    function Tabs() {
      const [value, setValue] = React.useState(chosen);
      chosen = value;
      return themed(
        <Box style={{ layout: { display: 'flex', width: px(1100) } }}>
          <SegmentedControl size="md" value={value} onChange={setValue} items={items} />
        </Box>,
      );
    }
    root = createTestRoot({ width: 1100, height: 200 });
    root.render(<Tabs />);
    await delay(300);
    root.renderer.flush();
    for (const { testId, value } of [...items.slice(1), ...items.toReversed()]) {
      const { id, x, y, width, height } = boundsOf(root, testId);
      root.renderer.nativeSimulateClick(x + width / 2, y + height / 2, 0);
      await delay(300);
      root.renderer.flush();
      expect([chosen, root.renderer.findByTestId(testId)?.id]).toEqual([value, id]);
    }
  },
  15_000,
);
