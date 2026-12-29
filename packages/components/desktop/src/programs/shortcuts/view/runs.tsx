/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { Box, Button, Row, ScrollView, Text } from '@kgx/ui';
import { useTranslation, type Message } from '../../../locale/i18n.js';
import { formatSystemDate, formatSystemTime, useSystemTimeLocale } from '../../../locale/system.js';
import type { Glyph } from '../glyphs.js';
import { type Hue, type RunStatus } from '../library/types.js';
import type { ShortcutsSession } from '../session.js';
import { Empty, Face, useLibrary } from './parts.js';

const STATUS: Readonly<Record<RunStatus, readonly [Message, Glyph, Hue]>> = {
  completed: ['Done', 'check', 'green'],
  failed: ['Failed', 'alert', 'red'],
  cancelled: ['Stopped', 'stop', 'gray'],
};

/** What ran, when, and how it ended. */
export function RunHistory({
  session,
}: {
  readonly session: ShortcutsSession;
}): React.ReactElement {
  const t = useTranslation();
  const system = useSystemTimeLocale();
  const { runs, shortcuts } = useLibrary(session);
  if (runs.length === 0)
    return (
      <Empty
        glyph="list"
        title={t('Nothing Has Run Yet')}
        text={t('Every run of a shortcut is written down here, with what went wrong.')}
      />
    );
  return (
    <ScrollView style={{ layout: { flexGrow: 1, minHeight: px(0), width: pct(100) } }}>
      <Box
        style={{
          layout: {
            display: 'flex',
            direction: 'column',
            gap: px(6),
            padding: insets(6, 20, 24, 20),
          },
        }}
      >
        <Row justify="end">
          <Button size="sm" onClick={() => session.clearRuns()}>
            {t('Clear History')}
          </Button>
        </Row>
        {runs.map((run, at) => {
          const [name, glyph, hue] = STATUS[run.status];
          const when = new Date(run.at);
          return (
            <Box
              key={`${run.at} ${at}`}
              style={{
                layout: {
                  display: 'flex',
                  direction: 'row',
                  alignItems: 'center',
                  gap: px(10),
                  padding: insets(8, 12),
                },
                corners: corners(12, 'superellipse', 1.4),
                material: new SolidMaterial(colorToken('surfaceElevated')),
              }}
            >
              <Face glyph={glyph} hue={hue} size={24} />
              <Box
                style={{
                  layout: { display: 'flex', direction: 'column', flexGrow: 1, width: px(0) },
                }}
              >
                <Text size={13} weight={600}>
                  {shortcuts.find(({ id }) => id === run.shortcut)?.name ?? t('Missing Shortcut')}
                </Text>
                <Text size={11.5} tone="muted">
                  {[
                    t(name),
                    run.by === 'automation' ? t('by an automation') : '',
                    run.problem ?? '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              </Box>
              <Text
                size={11.5}
                tone="muted"
                style={{ typography: { tabularNums: true, align: 'right' } }}
              >
                {`${formatSystemDate(system, when, { day: 'numeric', month: 'short' })}, ${formatSystemTime(system, when)}`}
              </Text>
            </Box>
          );
        })}
      </Box>
    </ScrollView>
  );
}
