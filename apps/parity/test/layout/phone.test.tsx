// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** Layout that is right in a browser and was wrong on a phone. */
import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import type { StyleProp, ViewStyle } from 'react-native';
import { px, pct, insets } from '@kgx/ir';
import { layOut, type Bounds } from './yoga.ts';

const PHONE = { width: 393, height: 851 };

type Layout = { readonly nativeEvent: { readonly layout: Bounds & { x: number; y: number } } };
/** What a control draws may depend on whether it is pressed. Here nothing is. */
type ByState<T> = T | ((state: { readonly pressed: boolean }) => T);
interface ViewProps {
  readonly nativeID?: string;
  readonly style?: ByState<StyleProp<ViewStyle>>;
  readonly contentContainerStyle?: StyleProp<ViewStyle>;
  readonly horizontal?: boolean;
  readonly onLayout?: (event: Layout) => void;
  readonly children?: ByState<React.ReactNode>;
}

const { listeners } = vi.hoisted(() => ({
  listeners: new Map<Element, (event: Layout) => void>(),
}));

vi.mock('react-native', async () => {
  const web = await import('react-native-web');
  const atRest = <T,>(value: ByState<T>): T =>
    value instanceof Function ? value({ pressed: false }) : value;
  const draw = (own: ViewStyle, text = false) =>
    function View({ nativeID, style, onLayout, children }: ViewProps) {
      return (
        <div
          ref={(element) => {
            if (element && onLayout) listeners.set(element, onLayout);
          }}
          id={nativeID}
          data-text={text || undefined}
          data-style={JSON.stringify(
            web.StyleSheet.flatten([own, atRest(style)]),
            (_, value: unknown) => (value instanceof web.Animated.Value ? undefined : value),
          )}
        >
          {atRest(children)}
        </div>
      );
    };
  const View = draw({});
  const Scrolls = draw({ flexGrow: 1, flexShrink: 1, overflow: 'scroll' });
  const ScrollView = ({ contentContainerStyle, children, style, ...rest }: ViewProps) => {
    const direction = { flexDirection: rest.horizontal ? 'row' : 'column' } as const;
    return (
      <Scrolls {...rest} style={[direction, atRest(style)]}>
        <View style={[direction, contentContainerStyle]}>{children}</View>
      </Scrolls>
    );
  };
  const Text = draw({}, true);
  const Animated = {
    ...web.Animated,
    View,
    Text,
    ScrollView,
    createAnimatedComponent: <T,>(component: T): T => component,
  };
  return { ...web, View, Text, Pressable: View, ScrollView, Animated };
});
vi.mock('react-native-svg', () => ({ SvgXml: () => null }));
vi.mock('expo-gl', () => ({}));

const { REACT_NATIVE_HOST } = await import('@kgx/renderer-mobile');
const { Box, KgxUiProvider, ScrollView, SegmentedControl, Stack, Text } = await import('@kgx/ui');

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

let root: Root | undefined;
afterEach(() => {
  act(() => root?.unmount());
  document.body.replaceChildren();
  listeners.clear();
});

/** Draws a page that scrolls, and lets it hear its own sizes until it has settled. */
function measure(node: React.ReactNode, passes = 3): (id: string) => Bounds {
  const page = document.createElement('div');
  document.body.append(page);
  root = createRoot(page);
  act(() =>
    root?.render(
      <KgxUiProvider host={REACT_NATIVE_HOST} viewportWidth={393} viewportHeight={851}>
        <Box style={{ layout: { display: 'flex', direction: 'column', height: pct(100) } }}>
          <ScrollView style={{ layout: { flexGrow: 1, minHeight: px(0) } }}>
            <Stack style={{ layout: { padding: insets(16) } }}>
              {node}
              <Box style={{ layout: { height: px(4000) } }} />
            </Stack>
          </ScrollView>
        </Box>
      </KgxUiProvider>,
    ),
  );
  let bounds = layOut(page, PHONE);
  for (let pass = 0; pass < passes; pass += 1) {
    const heard = bounds;
    act(() => {
      for (const [element, { width, height }] of heard)
        listeners.get(element)?.({ nativeEvent: { layout: { x: 0, y: 0, width, height } } });
    });
    bounds = layOut(page, PHONE);
  }
  return (id) => {
    const element = document.getElementById(id);
    const found = element && bounds.get(element);
    if (!found) throw new Error(`nothing is called ${id}`);
    return found;
  };
}

it('gives a rail in a long page the height of what is in it', () => {
  const size = measure(
    <Box id="dock" style={{ layout: { alignSelf: 'start', maxWidth: pct(100) } }}>
      <ScrollView id="rail" orientation="horizontal">
        <Box style={{ layout: { width: px(900), height: px(50), flexShrink: 0 } }} />
      </ScrollView>
    </Box>,
  );
  expect(size('rail').height).toBe(50);
  expect(size('dock').height).toBe(50);
});

it('gives a list the height of its rows, up to the most it may have', () => {
  const list = (id: string, height: number) => (
    <ScrollView id={id} style={{ layout: { maxHeight: px(300) } }}>
      <Box style={{ layout: { height: px(height) } }} />
    </ScrollView>
  );
  const size = measure([
    <React.Fragment key="short">{list('short', 90)}</React.Fragment>,
    <React.Fragment key="long">{list('long', 900)}</React.Fragment>,
  ]);
  expect(size('short').height).toBe(90);
  expect(size('long').height).toBe(300);
});

it('shares the width of a segmented control between its choices', () => {
  const size = measure(
    <SegmentedControl
      id="kind"
      value="hub"
      style={{ layout: { width: pct(100) } }}
      items={[
        { value: 'hub', label: <Text>Haus Hub</Text> },
        { value: 'ha', label: <Text>Home Assistant</Text> },
      ]}
    />,
  );
  const [bar, hub, ha] = [size('kind').width, size('kind-hub').width, size('kind-ha').width];
  expect(bar).toBe(361);
  expect(hub + ha).toBeLessThanOrEqual(bar);
  expect(ha).toBeGreaterThan(hub);
});

it('leaves a tile the width of its column when it must be higher than its ratio', () => {
  const size = measure(
    <Box style={{ layout: { width: px(175) } }}>
      <Box
        id="tile"
        style={{ layout: { width: pct(100), minHeight: px(124), aspectRatio: 16 / 9 } }}
      />
    </Box>,
  );
  expect(size('tile')).toEqual({ width: 175, height: 124 });
});

it('lets a layer from edge to edge cover the padding of its frame', () => {
  const size = measure(
    <Box style={{ layout: { position: 'relative', height: px(76), padding: insets(12, 14) } }}>
      <Box
        id="layer"
        style={{
          layout: { position: 'absolute', inset: insets(0), width: pct(100), height: pct(100) },
        }}
      />
    </Box>,
  );
  expect(size('layer')).toEqual({ width: 361, height: 76 });
});

it('puts the cells of a grid beside each other before it knows its width', () => {
  const size = measure(
    <Box id="grid" style={{ layout: { display: 'grid', gridColumns: 2, gap: px(11) } }}>
      <Box style={{ layout: { height: px(40) } }} />
      <Box style={{ layout: { height: px(40) } }} />
    </Box>,
    0,
  );
  expect(size('grid').height).toBe(40);
});
