/* SPDX-License-Identifier: Apache-2.0. */
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadImage } from '@napi-rs/canvas';
import { FrameDecoder, encodeFrame, type RuntimeMessage } from '@kgx/runtime';
import { loadRuntimeBundle } from '@kgx/runtime/node';
import { createNativeAppHost } from '@kgx/app/native';
import { operatingSystemOf } from '@kgx/app';
import { NODE_CANVAS_BACKEND } from '@kgx/renderer-canvas/node';
import { NODE_IMAGE_SAMPLER } from '@kgx/renderer-native/node';
import { TestRenderer, hasNativeTestRenderer } from '@kgx/react/testing';

if (!hasNativeTestRenderer) throw new Error('A real native GPU surface is required');
const os = operatingSystemOf(process.platform);
if (!os) throw new Error(`Unsupported host ${process.platform}`);
const host = createNativeAppHost({
  renderer: {},
  appId: 'org.kgx.nested-chart',
  platform: { os, engine: 'native' },
});
const bundle = loadRuntimeBundle(
  fileURLToPath(new URL('../dist/runtime.bundle.js', import.meta.url)),
);
const catalogue: unknown = JSON.parse(
  readFileSync(new URL('../../../../bindings/catalogue.json', import.meta.url), 'utf8'),
);
function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
assert.ok(record(catalogue));
const components = catalogue.components;
assert.ok(Array.isArray(components));
const chart: unknown = components.find(
  (entry: unknown) => record(entry) && entry.name === 'KgxChart',
);
assert.ok(record(chart) && Array.isArray(chart.props));
assert.ok(
  chart.props.some((field: unknown) => record(field) && field.name === 'circular'),
  'Catalogue lost the chart variant data',
);
assert.ok(
  record(catalogue.types) && record(catalogue.types.ChartCircularRingsData),
  'Nested data is missing from the catalogue',
);
const evidence = mkdtempSync(join(tmpdir(), 'kgx-nested-chart-'));
let passed = false;
const data = {
  unit: '$',
  rings: [
    {
      id: 'last',
      label: 'Last year',
      innerRadiusRatio: 0.25,
      outerRadiusRatio: 0.5,
      padAngleDeg: 0,
      items: [{ id: 'q1', label: 'Q1', value: 3200, color: '#df2438' }],
    },
    {
      id: 'this',
      label: 'This year',
      innerRadiusRatio: 0.65,
      outerRadiusRatio: 1,
      padAngleDeg: 0,
      items: [{ id: 'q1', label: 'Q1', value: 4800, color: '#2458df' }],
    },
  ],
};
try {
  for (const mode of ['dark', 'light'] as const) {
    const messages: RuntimeMessage[] = [];
    const decoder = new FrameDecoder((value) => messages.push(JSON.parse(JSON.stringify(value))));
    let renderer: TestRenderer | undefined;
    let disposed = 0;
    const session = bundle.createSession({
      appHost: host,
      canvas: NODE_CANVAS_BACKEND,
      imageSampler: NODE_IMAGE_SAMPLER,
      send: (bytes) => decoder.push(bytes),
      provider: { mode, viewport: { width: 300, height: 300, dpr: 1, reducedMotion: true } },
      surfaces: (_id, _options, dispatch) => {
        renderer = new TestRenderer({ width: 300, height: 300, dispatchEvent: dispatch });
        const owned = renderer;
        owned.clockPause();
        return {
          renderer: owned,
          update: () => {
            throw new Error('No live chrome');
          },
          dispose: () => {
            owned.dispose();
            disposed++;
          },
        };
      },
    });
    const send = (value: Record<string, unknown>) => session.push(encodeFrame({ v: 1, ...value }));
    try {
      send({
        type: 'mount',
        root: mode,
        tree: {
          id: 'chart',
          type: 'KgxChart',
          props: {
            id: 'chart',
            kind: 'donut',
            width: 240,
            height: 240,
            showLegend: false,
            motion: { updateDurationMs: 0, hoverDurationMs: 0 },
            circular: data,
          },
          events: ['onHoverChange'],
        },
      });
      assert.ok(renderer, 'No native owner was created');
      const activeRenderer = renderer;
      activeRenderer.flush();
      const errors = messages.filter((value) => value.type === 'error');
      assert.deepEqual(errors, []);
      const canvas = renderer.findByTestId('chart-canvas');
      assert.ok(canvas, 'The chart did not use the existing canvas host');
      const bounds = renderer.getElementBounds(canvas.id);
      assert.ok(bounds);
      assert.equal(bounds.width, 240);
      assert.equal(bounds.height, 240);
      const path = join(evidence, `${mode}.png`);
      renderer.captureScreenshot(path);
      const image = await loadImage(path);
      const scale = image.width / 300;
      assert.equal(image.height, 300 * scale);
      const context = NODE_CANVAS_BACKEND.createCanvas(image.width, image.height).getContext('2d');
      context.drawImage(image, 0, 0);
      for (const [x, expected] of [
        [156, [223, 36, 56, 255]],
        [200, [36, 88, 223, 255]],
      ] as const) {
        const pixel: Uint8ClampedArray = context.getImageData(
          Math.round((bounds.x + x) * scale),
          Math.round((bounds.y + 120) * scale),
          1,
          1,
        ).data;
        assert.deepEqual([...pixel], [...expected], `${mode} native ring pixels differ`);
      }
      for (const [x, expected, index] of [
        [156, '3,200', 0],
        [200, '4,800', 1],
      ] as const) {
        renderer.nativeSimulateMouseMove(bounds.x + x, bounds.y + 120);
        // React effects can publish after the native dispatch; wait on the observed wire event.
        const deadline = performance.now() + 5000;
        let event: RuntimeMessage | undefined;
        do {
          event = messages.findLast(
            (value) =>
              value.type === 'event' && value.name === 'onHoverChange' && value.args[1] === index,
          );
          if (event) break;
          assert.ok(performance.now() < deadline, `Missing ${mode} ring ${index} wire event`);
          await new Promise((resolve) => setTimeout(resolve, 1));
        } while (!event);
        assert.ok(event.type === 'event');
        assert.ok(JSON.stringify(event.args[0]).includes(expected), 'Tooltip lost the ring value');
      }
      send({
        type: 'patch',
        root: mode,
        seq: 1,
        ops: [
          {
            op: 'set',
            node: 'chart',
            props: {
              circular: {
                rings: [{ id: 42, items: [{ id: 'q1', label: 'Invalid id', value: 1 }] }],
              },
            },
          },
        ],
      });
      assert.ok(
        messages.some(
          (value) =>
            value.type === 'error' && value.code === 'render' && value.message.includes('ring ids'),
        ),
      );
      send({
        type: 'patch',
        root: mode,
        seq: 2,
        ops: [{ op: 'set', node: 'chart', props: { circular: data } }],
      });
      renderer.flush();
      assert.ok(
        renderer.findByTestId('chart-canvas'),
        'Native chart did not recover after invalid data',
      );
      await session.end();
      decoder.end();
      assert.equal(disposed, 1);
      assert.equal(renderer.getRetainedElementCount(), 0);
      assert.throws(() => activeRenderer.flush(), /disposed/i);
    } finally {
      session.dispose();
    }
  }
  passed = true;
  console.log(
    'PASS nested KgxChart through VM frames: catalogue variants, actual native Canvas/Skia/GPU RGBA in dark/light, independent hover values and cleanup',
  );
} finally {
  await host.dispose();
  if (passed) rmSync(evidence, { recursive: true, force: true });
  else console.error(`Nested chart evidence retained at ${evidence}`);
}
