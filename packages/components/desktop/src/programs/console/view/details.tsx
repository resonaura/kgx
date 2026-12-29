/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, insets, pct, px } from '@kgx/ir';
import { Box, Button, ScrollView, Text } from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import { formatMoment, useSystemTimeLocale } from '../../../locale/system.js';
import { clockOf, type Line } from '../log/book.js';
import { LEVEL_COLORS, LEVEL_NAMES } from '../names.js';
import type { ConsoleSession } from '../session.js';
import { SIGNS } from '../signs.js';
import { Tool } from '../../tools.js';
import { useLook } from './parts.js';

/** JSON in a message is easier to read with its parts below each other. */
function pretty(message: string): string {
  const from = message.search(/[{[]/);
  if (from < 0) return message;
  try {
    const value: unknown = JSON.parse(message.slice(from));
    return `${message.slice(0, from).trimEnd()}\n${JSON.stringify(value, null, 2)}`.trim();
  } catch {
    // It only looked so.
    return message;
  }
}

function Fact({ name, value }: { readonly name: string; readonly value: string }) {
  return (
    <Box
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          gap: px(8),
          width: px(250),
          flexGrow: 1,
          padding: insets(2, 12, 2, 0),
        },
      }}
    >
      <Text size={11.5} tone="muted" style={{ layout: { width: px(84), flexShrink: 0 } }}>
        {name}
      </Text>
      <Text size={11.5} style={{ layout: { flexGrow: 1, width: px(0) } }}>
        {value}
      </Text>
    </Box>
  );
}

/** All that is known of the message that is chosen. Its upper edge is pulled to make it higher. */
export function Details({
  session,
  line,
  most,
  onPull,
}: {
  readonly session: ConsoleSession;
  readonly line: Line;
  readonly most: number;
  readonly onPull: () => void;
}): React.ReactElement {
  const t = useTranslation();
  const system = useSystemTimeLocale();
  const { drawer } = useLook(session);
  const { level, time, process, pid, library, subsystem, category, activity, more } = line;
  const day = formatMoment(system, time, { dateStyle: 'medium' });
  const facts: readonly (readonly [string, string | undefined])[] = [
    [t('Type'), t(LEVEL_NAMES[level])],
    [t('Time'), `${day} ${clockOf(time)}`],
    [t('Process'), process],
    [t('PID'), pid === undefined ? undefined : String(pid)],
    [t('logLibrary'), library],
    [t('Subsystem'), subsystem],
    [t('Category'), category],
    [t('Activity'), activity],
    ...Object.entries(more ?? {}),
  ];
  const color = LEVEL_COLORS[level];
  return (
    <Box
      ariaLabel={t('Details')}
      style={{
        layout: {
          position: 'relative',
          display: 'flex',
          direction: 'column',
          width: pct(100),
          height: px(Math.min(drawer, most)),
          flexShrink: 0,
        },
        border: {
          width: 0,
          color: colorToken('border'),
          sides: { top: { width: 1, color: colorToken('border') } },
        },
      }}
    >
      <Box
        onPointerDownEvent={onPull}
        style={{
          layout: {
            position: 'absolute',
            inset: { left: px(0), right: px(0), top: px(-4) },
            height: px(9),
          },
          cursor: 'ns-resize',
        }}
      />
      <Box
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            gap: px(6),
            width: pct(100),
            padding: insets(8, 10, 6, 16),
            flexShrink: 0,
          },
        }}
      >
        <Text
          size={13}
          weight={600}
          style={{
            layout: { flexGrow: 1, width: px(0) },
            typography: { truncate: true, ...(color ? { color } : {}) },
          }}
        >
          {`${t(LEVEL_NAMES[level])} · ${process}`}
        </Text>
        <Button size="sm" onClick={() => session.copy(line)}>
          {t('Copy')}
        </Button>
        <Button size="sm" onClick={() => session.only('process', process)}>
          {t('Filter by Process')}
        </Button>
        <Button size="sm" onClick={() => session.hideSimilar(line)}>
          {t('Hide Similar')}
        </Button>
        <Tool label={t('Close')} icon={SIGNS.close} action={() => session.set({ line: null })} />
      </Box>
      <ScrollView
        style={{
          layout: { flexGrow: 1, height: px(0), minHeight: px(0), padding: insets(0, 16, 14, 16) },
        }}
      >
        <Text
          size={12}
          style={{
            typography: {
              fontFamily: 'mono',
              whiteSpace: 'pre-wrap',
              lineHeight: 1.4,
            },
          }}
        >
          {pretty(line.message)}
        </Text>
        <Box
          style={{
            layout: {
              display: 'flex',
              direction: 'row',
              wrap: 'wrap',
              width: pct(100),
              padding: insets(12, 0, 0, 0),
            },
          }}
        >
          {facts.map(([name, value]) => value && <Fact key={name} name={name} value={value} />)}
        </Box>
      </ScrollView>
    </Box>
  );
}
