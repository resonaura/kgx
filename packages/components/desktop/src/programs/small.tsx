/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  pct,
  px,
  rgba,
  SolidMaterial,
  type UiStyleSpec,
} from '@kgx/ir';
import { resolveColorToCss } from '@kgx/host';
import { around, linePath } from '@kgx/icons';
import { ClockHands, useClock } from '@kgx/shell';
import { Box, Pressable, Text, TextArea, useKgxUi, VectorGraphic } from '@kgx/ui';
import { WALLPAPERS, wallpaperMaterial } from '../core/wallpapers.js';
import type { Value } from '../core/value.js';

const fill: UiStyleSpec = { layout: { position: 'absolute', inset: insets(0) } };

/** What a program knows of one of its windows. It outlives the picture of the window. */
const useValue = <State,>(value: Value<State>) =>
  [React.useSyncExternalStore(value.subscribe, value.state, value.state), value.set] as const;

export function Notes({ value }: { readonly value: Value<string> }) {
  const [text, setText] = useValue(value);
  return (
    <Box style={fill}>
      <TextArea
        ariaLabel="Note"
        value={text}
        onChange={(next) => setText(() => next)}
        style={{
          layout: { width: pct(100), height: pct(100), padding: insets(6, 18) },
          material: new SolidMaterial(rgba(0, 0, 0, 0)),
          border: { width: 0, style: 'none', color: rgba(0, 0, 0, 0) },
          corners: corners(0),
          typography: { size: 15, lineHeight: 1.5, color: colorToken('textPrimary') },
        }}
      />
    </Box>
  );
}

const MARKS = Array.from({ length: 60 }, (_, index) => index);
const TOP = [0, 0] as const;

/** The marks of a dial, on a square of 200 around its middle. */
const marks = (long: boolean): string =>
  MARKS.filter((index) => (index % 5 === 0) === long)
    .map((index) => {
      const [from, to] = [around(TOP, long ? 86 : 91, index * 6), around(TOP, 96, index * 6)];
      return linePath([from[0] + 100, from[1] + 100], [to[0] + 100, to[1] + 100], long ? 2.4 : 1);
    })
    .join('');
const LONG = marks(true);
const SHORT = marks(false);
const DIAL = 220;

export function Clock() {
  const now = useClock();
  const { theme } = useKgxUi();
  const ink = colorToken('textPrimary');
  return (
    <Box
      style={{
        layout: {
          ...fill.layout,
          display: 'flex',
          direction: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: px(14),
        },
      }}
    >
      <Box
        role="img"
        ariaLabel={now.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
        style={{ layout: { position: 'relative', width: px(DIAL), height: px(DIAL) } }}
      >
        <VectorGraphic
          viewWidth={200}
          viewHeight={200}
          width={DIAL}
          height={DIAL}
          preserveColors
          paths={[
            { d: SHORT, fill: resolveColorToCss(colorToken('textSecondary'), theme, false) },
            { d: LONG, fill: resolveColorToCss(ink, theme, false) },
          ]}
        />
        <ClockHands
          hour={{ length: 0.5, width: 0.05, tail: 0.06, color: ink }}
          minute={{ length: 0.78, width: 0.034, tail: 0.06, color: ink }}
          second={{ length: 0.86, width: 0.014, tail: 0.16, color: rgba(255, 138, 0) }}
        />
      </Box>
      <Text tone="secondary" size={14}>
        {now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
      </Text>
    </Box>
  );
}

export function Photos() {
  const pictures = [...WALLPAPERS, ...WALLPAPERS].map((wallpaper, index) => ({
    ...wallpaper,
    dark: index >= WALLPAPERS.length,
  }));
  return (
    <Box
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px(0), top: px(0), right: px(0) },
          display: 'flex',
          direction: 'row',
          wrap: 'wrap',
          alignItems: 'start',
          gap: px(10),
          padding: insets(14),
        },
      }}
    >
      {pictures.map(({ id, name, dark }) => (
        <Box
          key={`${id}-${dark}`}
          role="img"
          ariaLabel={dark ? `${name} at Night` : name}
          style={{
            layout: { width: px(132), height: px(92) },
            corners: corners(8, 'round'),
            material: wallpaperMaterial(id, dark),
          }}
        />
      ))}
    </Box>
  );
}

/** One key of a small calculator that works from the left to the right. */
export interface Sum {
  readonly shown: string;
  readonly held: number | null;
  readonly sign: string | null;
  /** The next figure begins a new number. */
  readonly fresh: boolean;
}

export const NO_SUM: Sum = { shown: '0', held: null, sign: null, fresh: true };

const work = (a: number, sign: string, b: number): number =>
  sign === '+' ? a + b : sign === '−' ? a - b : sign === '×' ? a * b : a / b;

export function pressKey(sum: Sum, key: string): Sum {
  if (key === 'C') return NO_SUM;
  if (/^[0-9.]$/.test(key)) {
    const before = sum.fresh ? '0' : sum.shown;
    if (key === '.' && before.includes('.')) return sum;
    const shown = before === '0' && key !== '.' ? key : before + key;
    return shown.length > 12 ? sum : { ...sum, shown, fresh: false };
  }
  if (key === '±') return { ...sum, shown: String(-Number(sum.shown)) };
  if (key === '%') return { ...sum, shown: String(Number(sum.shown) / 100), fresh: true };
  const value =
    sum.held !== null && sum.sign !== null && !sum.fresh
      ? work(sum.held, sum.sign, Number(sum.shown))
      : Number(sum.shown);
  const shown = String(Number(value.toPrecision(10)));
  return key === '='
    ? { shown, held: null, sign: null, fresh: true }
    : { shown, held: value, sign: key, fresh: true };
}

const ROWS = ['C±%÷', '789×', '456−', '123+', '0.='];

export function Calculator({ value }: { readonly value: Value<Sum> }) {
  const [sum, setSum] = useValue(value);
  const button = (key: string) => {
    const sign = '÷×−+='.includes(key);
    return (
      <Pressable
        key={key}
        ariaLabel={key}
        onActivate={() => setSum((before) => pressKey(before, key))}
        style={{
          layout: {
            // `0` is as wide as two keys and the gap between them.
            width: px(key === '0' ? 104 : 48),
            flexGrow: 1,
            height: px(40),
            padding: insets(0),
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            justifyContent: 'center',
          },
          corners: corners(20, 'round'),
          cursor: 'default',
          material: new SolidMaterial(
            sign ? rgba(255, 149, 0) : colorToken('textPrimary', 'C±%'.includes(key) ? 0.22 : 0.12),
          ),
        }}
      >
        <Text
          size={17}
          weight={500}
          style={{
            typography: { color: sign ? rgba(255, 255, 255) : colorToken('textPrimary') },
          }}
        >
          {key}
        </Text>
      </Pressable>
    );
  };
  return (
    <Box
      style={{
        layout: { ...fill.layout, display: 'flex', padding: insets(4, 8, 8, 8), gap: px(8) },
      }}
    >
      <Box
        role="status"
        ariaLabel={sum.shown}
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            justifyContent: 'end',
            alignItems: 'end',
            flexGrow: 1,
            padding: insets(0, 8),
          },
        }}
      >
        <Text tone="primary" size={sum.shown.length > 8 ? 24 : 36} weight={400}>
          {sum.shown}
        </Text>
      </Box>
      {ROWS.map((row) => (
        <Box key={row} style={{ layout: { display: 'flex', direction: 'row', gap: px(8) } }}>
          {[...row].map(button)}
        </Box>
      ))}
    </Box>
  );
}
