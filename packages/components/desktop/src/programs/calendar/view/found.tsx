/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useSystemTimeLocale } from '../../../locale/system.js';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { Box, Pressable, Text } from '@kgx/ui';
import { listOf } from '../library/change.js';
import { spanWords } from '../library/words.js';
import { dayOf } from '../time/zone.js';
import { nameOf, type CalendarSession } from '../session.js';
import { Swatch, useCalendar, useLook } from './parts.js';
import { useTranslation } from '../../../locale/i18n.js';

/** What a search found. A press goes to the day of it. */
export function Found({ session }: { readonly session: CalendarSession }) {
  const t = useTranslation();
  const system = useSystemTimeLocale();
  const library = useCalendar(session);
  useLook(session);
  const found = session.found();
  return (
    <Box
      role="listbox"
      ariaLabel={t('Found events')}
      style={{
        layout: {
          flexGrow: 1,
          minHeight: px(0),
          width: pct(100),
          overflowY: 'auto',
          padding: insets(4, 10),
        },
      }}
    >
      {found.length === 0 && (
        <Box
          style={{
            layout: { display: 'flex', justifyContent: 'center', padding: insets(40, 0) },
          }}
        >
          <Text size={13} tone="muted">
            {t('No events')}
          </Text>
        </Box>
      )}
      {found.map((one) => (
        <Pressable
          key={nameOf(one)}
          role="option"
          ariaLabel={one.what.title}
          onActivate={() => session.set({ query: '', day: dayOf(one.start), picked: nameOf(one) })}
          style={{
            layout: {
              display: 'flex',
              direction: 'row',
              alignItems: 'center',
              gap: px(10),
              width: pct(100),
              padding: insets(8, 10),
            },
            corners: corners(10, 'superellipse', 1.4),
            states: { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.06)) } },
          }}
        >
          <Swatch color={listOf(library, one.event.calendar)?.color ?? 'hueBlue'} size={11} />
          <Box style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
            <Text size={13} weight={600} tone="primary" style={{ typography: { truncate: true } }}>
              {one.what.title}
            </Text>
            <Text size={12} tone="muted">
              {[spanWords(one.start, one.end, one.what, system), one.what.place]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          </Box>
        </Pressable>
      ))}
    </Box>
  );
}
