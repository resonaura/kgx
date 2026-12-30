/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { insets, pct, px } from '@kgx/ir';
import { AgendaMonthGlance, Box, busyDays, CalendarDate, Row, Text } from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import { useSystemTimeLocale } from '../../../locale/system.js';
import { Tool } from '../../tools.js';
import { dateOfWall, type CalendarSession } from '../session.js';
import { useCalendar, useLook, WEEK_STARTS } from './parts.js';

const dateOf = (wall: number): CalendarDate => {
  const date = new Date(wall);
  return new CalendarDate(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
};

/** A small month beside the days. It turns over on its own, and goes along with the day. */
export function Glance({ session }: { readonly session: CalendarSession }): React.ReactElement {
  const t = useTranslation();
  const system = useSystemTimeLocale();
  useCalendar(session);
  const { day } = useLook(session);
  const chosen = React.useMemo(() => dateOf(day), [day]);
  const [shown, setShown] = React.useState(() => chosen.set({ day: 1 }));
  React.useEffect(() => setShown(chosen.set({ day: 1 })), [chosen]);
  const now = session.today();
  const today = React.useMemo(() => dateOf(now), [now]);
  const [locale] = system.preferredLanguages;
  const around = session.around();
  const busy = React.useMemo(
    () =>
      busyDays(
        around.map(({ start, end }) => ({ start: dateOfWall(start), end: dateOfWall(end) })),
        shown.year,
      ),
    [around, shown.year],
  );
  const open = React.useCallback(
    (date: CalendarDate) => session.set({ day: Date.UTC(date.year, date.month - 1, date.day) }),
    [session],
  );
  const title = new Intl.DateTimeFormat(locale, {
    month: 'long',
    // The year is only said where it is another one.
    ...(shown.year === today.year ? {} : { year: 'numeric' as const }),
    timeZone: 'UTC',
  }).format(shown.toDate('UTC'));
  return (
    <Box style={{ layout: { width: pct(100), padding: insets(6, 8, 10, 8), flexShrink: 0 } }}>
      <Row
        align="center"
        gapPx={2}
        style={{ layout: { width: pct(100), padding: insets(0, 0, 2, 4) } }}
      >
        <Text
          size={12}
          weight={600}
          tone="primary"
          style={{ layout: { flexGrow: 1, minWidth: px(0) }, typography: { truncate: true } }}
        >
          {title.slice(0, 1).toLocaleUpperCase(locale) + title.slice(1)}
        </Text>
        <Tool
          label={t('Previous Month')}
          icon="chevron-left"
          action={() => setShown(shown.add({ months: -1 }))}
        />
        <Tool
          label={t('Next Month')}
          icon="chevron-right"
          action={() => setShown(shown.add({ months: 1 }))}
        />
      </Row>
      <AgendaMonthGlance
        year={shown.year}
        month={shown.month}
        locale={locale}
        firstDayOfWeek={WEEK_STARTS[system.firstDayOfWeek]}
        busy={busy}
        today={today}
        chosen={chosen}
        onOpenDay={open}
      />
    </Box>
  );
}
