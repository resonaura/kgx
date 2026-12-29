/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { Box, ContextMenu, Pressable, Text } from '@kgx/ui';
import { listMenu } from '../menus.js';
import type { CalendarSession } from '../session.js';
import { Swatch, useCalendar } from './parts.js';
import { useTranslation, useLocalize, localizeMenu } from '../../../locale/i18n.js';

/** The calendars. A press shows the events of one, or hides them. */
export function Lists({ session }: { readonly session: CalendarSession }) {
  const t = useTranslation();
  const localize = useLocalize();
  const { lists } = useCalendar(session);
  return (
    <Box role="group" ariaLabel={t('Calendars')} style={{ layout: { width: pct(100) } }}>
      <Text
        size={11}
        weight={600}
        tone="muted"
        style={{ layout: { padding: insets(14, 10, 4, 10) } }}
      >
        {t('On This Computer')}
      </Text>
      {lists.map((list) => (
        <ContextMenu
          key={list.id}
          aria-label={list.name}
          items={localizeMenu(listMenu(session, list), localize)}
          style={{ layout: { width: pct(100) } }}
        >
          <Pressable
            role="checkbox"
            ariaChecked={!list.hidden}
            ariaLabel={list.name}
            onActivate={() => session.toggleList(list.id)}
            style={{
              layout: {
                display: 'flex',
                direction: 'row',
                alignItems: 'center',
                gap: px(8),
                width: pct(100),
                height: px(30),
                padding: insets(0, 10),
              },
              corners: corners(9, 'superellipse', 1.4),
              states: { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.06)) } },
            }}
          >
            <Swatch color={list.color} on={!list.hidden} />
            <Text
              size={13}
              weight={500}
              tone="primary"
              style={{
                layout: { flexGrow: 1, minWidth: px(0) },
                typography: { truncate: true },
              }}
            >
              {list.name}
            </Text>
          </Pressable>
        </ContextMenu>
      ))}
    </Box>
  );
}
