/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useSystemTimeLocale, formatMoment } from '../../../locale/system.js';
import { TIME_LOCALE, type TimeLocale } from '../../../locale/state.js';
import * as React from 'react';
import { colorToken, corners, insets, px, rgba, SolidMaterial, transparentColor } from '@kgx/ir';
import {
  Box,
  ContextMenu,
  Pressable,
  resolveWindowColors,
  ScrollView,
  Text,
  useKgxUi,
} from '@kgx/ui';
import { useWindowMaterial } from '../../../view/material.js';
import type { ProgramWindow } from '../../host.js';
import type { PastSum } from '../kept.js';
import { showTokens } from '../model/expression.js';
import { showNumber } from '../model/numbers.js';
import type { CalculatorSession } from '../session.js';
import { Rule } from './display.js';
import { Header } from './header.js';
import { HISTORY } from './layout.js';
import { useTranslation, useLocalize } from '../../../locale/i18n.js';

const DAY = 86_400_000;

/** Under which heading a time is: the days near by have names of their own. */
export function dayName(at: number, now: number, system: TimeLocale = TIME_LOCALE): string {
  const midnight = new Date(now).setHours(0, 0, 0, 0);
  if (at >= midnight) return 'Today';
  // A day of a change of the clock is not 24 hours long.
  if (at >= new Date(midnight - DAY / 2).setHours(0, 0, 0, 0)) return 'Yesterday';
  if (at >= midnight - 7 * DAY) return 'Previous 7 Days';
  const [then, today] = [new Date(at), new Date(now)];
  if (then.getFullYear() !== today.getFullYear()) return String(then.getFullYear());
  return formatMoment(system, at, { month: 'long' });
}

function Line({ session, sum }: { readonly session: CalculatorSession; readonly sum: PastSum }) {
  const t = useTranslation();
  const line = showTokens(sum.tokens, session.state);
  const result = showNumber(sum.value, session.state);
  return (
    <ContextMenu
      aria-label={`${line} = ${result}`}
      items={[
        { label: t('Copy Expression'), onSelect: () => session.host.copy(line) },
        { label: t('Copy Result'), onSelect: () => session.host.copy(result) },
        'separator',
        { label: t('Delete'), destructive: true, onSelect: () => session.forget(sum.id) },
        { label: t('Clear History'), destructive: true, onSelect: session.forgetAll },
      ]}
    >
      <Pressable
        ariaLabel={`${line} = ${result}`}
        title={line}
        onActivate={() => session.restore(sum.id)}
        style={{
          layout: {
            display: 'flex',
            direction: 'column',
            alignItems: 'start',
            gap: px(2),
            width: px(HISTORY - 16),
            padding: insets(9, 8),
            overflow: 'hidden',
          },
          corners: corners(8),
          material: new SolidMaterial(rgba(0, 0, 0, 0)),
          states: { hover: { material: new SolidMaterial(colorToken('selectionHighlight')) } },
        }}
      >
        <Text size={11.5} tone="secondary" style={{ typography: { truncate: true } }}>
          {line}
        </Text>
        <Text size={13} weight={600} style={{ typography: { tabularNums: true } }}>
          {result}
        </Text>
      </Pressable>
    </ContextMenu>
  );
}

/** What was counted before, the newest first. */
export function Past({
  window,
  session,
}: {
  readonly window: ProgramWindow;
  readonly session: CalculatorSession;
}) {
  const localize = useLocalize();
  const t = useTranslation();
  const system = useSystemTimeLocale();
  const { past } = session.state;
  const { theme } = useKgxUi();
  const vibrancy = useWindowMaterial('vibrancy');
  const sidebarBorder = resolveWindowColors(theme).sidebarBorder;
  const now = Date.now();
  return (
    <Box
      role="region"
      ariaLabel={t('History')}
      style={{
        layout: {
          width: px(HISTORY),
          flexShrink: 0,
          display: 'flex',
          direction: 'column',
          minHeight: px(0),
        },
        // The shell has the glass behind the window, where there is one.
        material: window.backdrop ? new SolidMaterial(transparentColor) : vibrancy,
        border: {
          width: 0,
          style: 'solid',
          color: sidebarBorder,
          sides: { right: { width: 1, color: sidebarBorder } },
        },
      }}
    >
      <Header window={window} session={session} history lights mode={false} />
      {past.length === 0 ? (
        <Box style={{ layout: { padding: insets(12, 16) } }}>
          <Text size={13} tone="secondary">
            {t('What you count stays here.')}
          </Text>
        </Box>
      ) : (
        <ScrollView style={{ layout: { flexGrow: 1, minHeight: px(0), height: px(0) } }}>
          <Box
            style={{
              layout: { display: 'flex', direction: 'column', padding: insets(0, 8, 10, 8) },
            }}
          >
            {past.map((sum, index) => {
              const day = dayName(sum.at, now, system);
              const before = past[index - 1];
              const first = !before || dayName(before.at, now, system) !== day;
              return (
                <React.Fragment key={sum.id}>
                  {first && (
                    <Box style={{ layout: { padding: insets(index === 0 ? 4 : 14, 8, 4, 8) } }}>
                      <Text size={11} weight={700} tone="secondary">
                        {localize(day)}
                      </Text>
                    </Box>
                  )}
                  <Box style={{ layout: { padding: insets(0, 8) } }}>
                    <Rule />
                  </Box>
                  <Line session={session} sum={sum} />
                </React.Fragment>
              );
            })}
          </Box>
        </ScrollView>
      )}
    </Box>
  );
}
