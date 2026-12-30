/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useSystemTimeLocale } from '../../../locale/system.js';
import type * as React from 'react';
import { colorToken, corners, insets, mixColor, px, SolidMaterial } from '@kgx/ir';
import { Box, Button, KgxIcon, Pressable, Row, Text } from '@kgx/ui';
import { isLink } from '../../notes/library/read.js';
import { listOf } from '../library/change.js';
import type { Occurrence } from '../library/occur.js';
import { alarmWords, ruleWords, spanWords } from '../library/words.js';
import type { CalendarSession } from '../session.js';
import { Tool } from '../../tools.js';
import { Swatch, useCalendar } from './parts.js';
import { useTranslation } from '../../../locale/i18n.js';

function Fact({ icon, children }: { readonly icon: string; readonly children: React.ReactNode }) {
  return (
    <Row gapPx={8} align="start">
      <Box style={{ layout: { padding: insets(1, 0, 0, 0), flexShrink: 0 } }}>
        <KgxIcon name={icon} size={14} strokeWidth={1.8} color={colorToken('textMuted')} />
      </Box>
      <Box style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>{children}</Box>
    </Row>
  );
}

/** What is known of the event that is chosen. */
export function EventCard({
  session,
  one,
  side,
}: {
  readonly session: CalendarSession;
  readonly one: Occurrence;
  /** Where it does not lie over the event. */
  readonly side: 'left' | 'right';
}) {
  const t = useTranslation();
  const system = useSystemTimeLocale();
  const library = useCalendar(session);
  const { event, what } = one;
  const list = listOf(library, event.calendar);
  const readOnly = event.readOnly === true || session.sync.isReadOnlyList(event.calendar);
  const line = (text: string) => (
    <Text size={12} tone="secondary">
      {text}
    </Text>
  );
  return (
    <Box
      role="dialog"
      ariaLabel={what.title || t('New Event')}
      style={{
        layout: {
          position: 'absolute',
          zIndex: 5,
          inset: { bottom: px(14), ...(side === 'left' ? { left: px(14) } : { right: px(14) }) },
          display: 'flex',
          direction: 'column',
          gap: px(8),
          width: px(260),
          padding: insets(12, 14),
        },
        corners: corners(16, 'superellipse', 1.4),
        material: new SolidMaterial(
          // Nothing of the days behind it is seen through.
          mixColor(colorToken('canvas'), colorToken('textPrimary'), 0.04),
        ),
        border: { width: 1, style: 'solid', color: colorToken('border') },
        shadows: [{ offsetX: 0, offsetY: 6, blurRadius: 22, color: colorToken('shadow') }],
      }}
    >
      <Row gapPx={8} align="center">
        {list && <Swatch color={list.color} size={11} />}
        <Text
          size={14}
          weight={700}
          tone="primary"
          style={{ layout: { flexGrow: 1, minWidth: px(0) } }}
        >
          {what.title || t('New Event')}
        </Text>
        <Tool label={t('Close')} icon="close" action={() => session.set({ picked: null })} />
      </Row>
      <Fact icon="clock">{line(spanWords(one.start, one.end, what, system))}</Fact>
      {event.zone !== null && event.zone !== session.zone && (
        <Fact icon="globe">{line(event.zone.replaceAll('_', ' '))}</Fact>
      )}
      {event.rule && <Fact icon="refresh">{line(ruleWords(event.rule, system))}</Fact>}
      {what.place !== '' && <Fact icon="compass">{line(what.place)}</Fact>}
      {what.alarms.length > 0 && (
        <Fact icon="bell">
          {line(what.alarms.map((before) => alarmWords(before, system)).join(', '))}
        </Fact>
      )}
      {isLink(what.url) && (
        <Fact icon="link">
          <Pressable role="link" onActivate={() => session.host.openLink(what.url)}>
            <Text size={12} tone="accent" style={{ typography: { truncate: true } }}>
              {what.url}
            </Text>
          </Pressable>
        </Fact>
      )}
      {what.text !== '' && (
        <Box style={{ layout: { maxHeight: px(120), overflowY: 'auto' } }}>{line(what.text)}</Box>
      )}
      {readOnly ? (
        <Text size={11} tone="muted">
          {t('Subscribed calendar (read-only)')}
        </Text>
      ) : (
        <Row justify="end" gapPx={8}>
          <Button size="sm" destructive onClick={() => session.remove(one)}>
            {t('Delete')}
          </Button>
          <Button size="sm" variant="primary" onClick={() => session.open()}>
            {t('Edit…')}
          </Button>
        </Row>
      )}
    </Box>
  );
}
