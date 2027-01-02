/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, insets, px, SolidMaterial } from '@kgx/ir';
import { Box, useKgxUi } from '@kgx/ui';
import type { ProgramWindow } from '../host.js';
import { useWindowKeys } from '../keys.js';
import { pressCalculatorKey } from './menus.js';
import type { CalculatorSession } from './session.js';
import { Bits, CodeTools } from './view/bits.js';
import { Converter } from './view/convert.js';
import { Display } from './view/display.js';
import { Formulas } from './view/formulas.js';
import { Header } from './view/header.js';
import { Past } from './view/history.js';
import { GAP, Key, Keys, type KeyLook } from './view/key.js';
import {
  CODE_KEYS,
  CODE_PAD,
  EDGE,
  FUNCTION_KEYS,
  HISTORY,
  LABELS,
  NAMES,
  PAD,
  SECOND,
  sizeOf,
} from './view/layout.js';
import { useLocalize } from '../../locale/i18n.js';

const lookOf = (key: string, code: boolean): KeyLook =>
  /^[÷×−+=]$/.test(key)
    ? 'sign'
    : /^[0-9.±]$/.test(key) || (code && /^([A-F]|FF|00)$/.test(key))
      ? 'figure'
      : /^(⌫|A?C|%)$/.test(key) && !(code && key === '⌫')
        ? 'tool'
        : 'more';

export function CalculatorApp({
  window,
  session,
}: {
  readonly window: ProgramWindow;
  readonly session: CalculatorSession;
}): React.ReactElement {
  const localize = useLocalize();
  const { kept, work, shown } = session;
  const state = React.useSyncExternalStore(kept.subscribe, kept.state, kept.state);
  const { sum, code } = React.useSyncExternalStore(work.subscribe, work.state, work.state);
  const { second } = React.useSyncExternalStore(shown.subscribe, shown.state, shown.state);
  const { mode, rad, memory } = state;
  const programmer = mode === 'programmer';
  const formulas = mode === 'formulas';
  const converting = state.converting && !programmer && !formulas;
  const history = state.history && !programmer && !formulas;
  const wanted = sizeOf(state);

  const { resize, width: measuredWidth, height: measuredHeight } = window;
  const { width: wide, height: high } = wanted;
  const sizes = React.useRef(new Map<string, typeof wanted>());
  const previous = React.useRef<string | undefined>(undefined);
  const reachedLayout = React.useRef<string | undefined>(undefined);
  const retryCount = React.useRef(0);
  // Changes in the host callback or a delayed configure must not trigger a second resize.
  // Different keypad layouts and the graph each remember their user-adjusted bounds.
  React.useLayoutEffect(() => {
    const layout = mode + '/' + wide + '/' + high;
    const current = { width: measuredWidth, height: measuredHeight };
    const fits = measuredWidth >= wide && measuredHeight >= high;
    if (previous.current === layout) {
      if (fits) {
        reachedLayout.current = layout;
        retryCount.current = 0;
        sizes.current.set(layout, current);
      } else if (reachedLayout.current !== layout && retryCount.current < 3) {
        // Initial mount can see a temporary default/manifest size (e.g. 800×600 fallback or
        // 230×408 basic manifest size) before Wayland configure settles; enforce the mode's
        // minimum dimensions once the real undersized window dimensions arrive.
        retryCount.current += 1;
        const target = sizes.current.get(layout) ?? { width: wide, height: high };
        resize?.({
          width: Math.max(wide, target.width),
          height: Math.max(high, target.height),
        });
      }
      return;
    }
    const initial = previous.current === undefined;
    const isFallback = initial && measuredWidth === 800 && measuredHeight === 600;
    previous.current = layout;
    reachedLayout.current = undefined;
    retryCount.current = 0;
    const next =
      sizes.current.get(layout) ??
      (initial && fits && !isFallback ? current : { width: wide, height: high });
    sizes.current.set(layout, next);
    if (measuredWidth !== next.width || measuredHeight !== next.height) {
      resize?.(next);
    } else if (fits && !isFallback) {
      reachedLayout.current = layout;
    }
  }, [mode, resize, measuredWidth, measuredHeight, wide, high]);

  const { viewport } = useKgxUi();
  const { backdrop, width: windowWidth, height: windowHeight } = window;
  React.useLayoutEffect(() => {
    backdrop?.([{ x: 0, y: 0, width: windowWidth, height: windowHeight }], 'vibrancy');
  }, [backdrop, windowWidth, windowHeight]);
  const through = backdrop !== undefined && !viewport.reducedTransparency;
  const ground = useWindowKeys(window);
  const width = windowWidth - (history ? HISTORY : 0);
  const inOneRow = width >= wanted.width * 0.7;

  const last = sum.tokens.at(-1)?.kind;
  const typing =
    session.way === 'code'
      ? !code.fresh && code.waits.length > 0
      : sum.counted === null && sum.tokens.length > 1 && last === 'typed';
  const key = (written: string): React.ReactNode => {
    const other = second ? SECOND[written] : undefined;
    const name = written === 'AC' && typing ? 'C' : (other ?? written);
    const enter = state.stacked && name === '=';
    const clears = name === 'C' || name === '⌫';
    const angle = name === 'Rad';
    const label = angle ? (rad ? 'Deg' : 'Rad') : enter ? 'enter' : (LABELS[name] ?? name);
    const action = (): void => {
      if (name === '2nd') session.turnSecond();
      else if (angle) session.set({ rad: !rad });
      else session.press(name);
    };
    const figure = /^[0-9A-F]$/.test(name) ? Number.parseInt(name, 16) : name === 'FF' ? 15 : 0;
    return (
      <Key
        label={label}
        name={localize(
          enter ? 'Enter' : angle ? (rad ? 'Use Degrees' : 'Use Radians') : (NAMES[name] ?? label),
        )}
        look={lookOf(name, programmer)}
        on={name === '2nd' ? second : name === 'mr' ? memory !== null : false}
        disabled={
          (programmer && figure >= code.base) ||
          (state.stacked && (name === '(' || name === ')')) ||
          ((name === 'mr' || name === 'mc') && memory === null)
        }
        action={action}
        held={clears ? () => session.press('AC') : undefined}
      />
    );
  };

  return (
    <Box
      boxRef={ground}
      tabIndex={0}
      dataKind="calculator-app"
      dataAttrs={{ 'data-mode': mode }}
      onKeyDown={(event) => {
        if (!pressCalculatorKey(session, event)) return;
        event.preventDefault();
        event.stopPropagation();
      }}
      style={{
        layout: {
          position: 'absolute',
          inset: insets(0),
          display: 'flex',
          direction: 'row',
          overflow: 'hidden',
        },
        typography: { color: colorToken('textPrimary') },
      }}
    >
      {history && <Past window={window} session={session} />}
      {formulas && <Formulas window={window} session={session} />}
      {!formulas && (
        <Box
          style={{
            layout: {
              display: 'flex',
              direction: 'column',
              flexGrow: 1,
              width: px(0),
              minWidth: px(0),
              padding: insets(0, EDGE, EDGE, EDGE),
            },
            material: new SolidMaterial(
              through ? colorToken('surface', 0.58) : colorToken('surface'),
            ),
          }}
        >
          <Box style={{ layout: { margin: insets(0, -EDGE), flexShrink: 0 } }}>
            <Header
              window={window}
              session={session}
              history={!programmer && !history}
              lights={!history}
            />
          </Box>
          <Display session={session} width={width - 2 * EDGE}>
            {converting ? <Converter session={session} width={width - 2 * EDGE} /> : undefined}
          </Display>
          {programmer && <CodeTools session={session} />}
          {programmer && state.bits && <Bits session={session} />}
          <Box
            style={{
              layout: {
                display: 'flex',
                direction: inOneRow ? 'row' : 'column',
                alignItems: 'stretch',
                gap: px(GAP),
                flexShrink: 0,
              },
            }}
          >
            {mode !== 'basic' && (
              <Keys
                rows={programmer ? CODE_KEYS : FUNCTION_KEYS}
                columns={programmer ? 4 : 6}
                beside={inOneRow}
              >
                {key}
              </Keys>
            )}
            <Keys rows={programmer ? CODE_PAD : PAD} columns={4} beside={inOneRow}>
              {key}
            </Keys>
          </Box>
        </Box>
      )}
    </Box>
  );
}
