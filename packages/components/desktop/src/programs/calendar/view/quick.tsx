/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostBounds } from '@kgx/host';
import { colorToken, px } from '@kgx/ir';
import { Box, Button, Input, KgxIcon, Row, Select, Text } from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import { useSystemTimeLocale } from '../../../locale/system.js';
import { listOf } from '../library/change.js';
import { spanWords } from '../library/words.js';
import type { Quick } from '../quick.js';
import type { CalendarSession } from '../session.js';
import { readWall } from '../time/zone.js';
import { Beside } from './beside.js';
import { Swatch, useCalendar } from './parts.js';

/** A new event beside its place among the others: a line for all of it, and where it goes. */
export function QuickCard({
  session,
  quick,
  area,
  of,
}: {
  readonly session: CalendarSession;
  readonly quick: Quick;
  readonly area: HostBounds;
  readonly of: HostBounds | null;
}): React.ReactElement {
  const t = useTranslation();
  const system = useSystemTimeLocale();
  const library = useCalendar(session);
  const { draft, base, text } = quick;
  // While the person types, the event goes where the text says, and the card stays under the hand.
  const held = React.useRef(of);
  if (of && draft.start === base.start) held.current = of;
  const list = listOf(library, draft.calendar);
  const { quick: events } = session;
  return (
    <Beside label={t('New Event')} area={area} of={held.current}>
      <Input
        autoFocus
        fullWidth
        aria-label={t('New Event')}
        placeholder={t('Lunch tomorrow at 1 pm')}
        value={text}
        onChange={(next) => events.type(next)}
        onSubmit={() => events.add()}
      />
      <Row gapPx={8} align="center">
        <KgxIcon name="clock" size={14} strokeWidth={1.8} color={colorToken('textMuted')} />
        <Text size={12} weight={600} tone="secondary">
          {spanWords(readWall(draft.start) ?? 0, readWall(draft.end) ?? 0, draft, system)}
        </Text>
      </Row>
      <Input
        fullWidth
        aria-label={t('Place')}
        placeholder={t('Place')}
        value={draft.place}
        onChange={(place) => events.change({ place })}
        onSubmit={() => events.add()}
      />
      <Row gapPx={8} align="center">
        {list && <Swatch color={list.color} size={11} />}
        <Box style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
          <Select
            aria-label={t('Calendar')}
            value={draft.calendar}
            size="sm"
            items={library.lists
              .filter(({ id }) => !session.sync.isReadOnlyList(id))
              .map(({ id, name }) => ({ value: id, label: name }))}
            onChange={(calendar) => events.change({ calendar })}
          />
        </Box>
      </Row>
      <Row justify="end" gapPx={8}>
        <Button size="sm" onClick={() => events.detail()}>
          {t('Details…')}
        </Button>
        <Button size="sm" variant="primary" onClick={() => events.add()}>
          {t('Add')}
        </Button>
      </Row>
    </Beside>
  );
}
