/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { autoLength, colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { Box, KgxIcon, Pressable, Row, Text, VirtualList } from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import { CATEGORY_SIGNS } from '../icons.js';
import { asks } from '../library/query.js';
import { CATEGORIES, type Category } from '../library/types.js';
import { countCategory, hasCategories, type Row as MailRow } from '../library/view.js';
import { CATEGORY_COLORS, CATEGORY_NAMES, FILTER_NAMES } from '../names.js';
import type { MailSession } from '../session.js';
import { Nothing, useLook, useMail } from './parts.js';
import { MessageRow, rowHeight } from './row.js';

const ALL = [...CATEGORIES, 'all'] as const;

/** The kinds of mail: the chosen one says its name, the others only show their signs. */
function Categories({
  session,
  now,
  width,
}: {
  readonly session: MailSession;
  readonly now: number;
  readonly width: number;
}) {
  const t = useTranslation();
  const library = useMail(session);
  const { category } = library.preferences;
  const chip = (one: Category | 'all'): React.ReactElement => {
    const on = one === category;
    const unread = one === 'all' || on ? 0 : countCategory(library, one, now);
    const name = t(CATEGORY_NAMES[one]);
    const other = Math.max(34, Math.min(46, (width - 24 - 126 - 24) / 4));
    return (
      <Pressable
        key={one}
        role="tab"
        ariaLabel={unread > 0 ? `${name}, ${unread}` : name}
        ariaSelected={on}
        title={name}
        onActivate={() => {
          session.prefer({ category: one });
          session.set({ chosen: [] });
        }}
        style={{
          layout: {
            position: 'relative',
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: px(6),
            height: px(30),
            width: on ? autoLength : px(other),
            flexGrow: on ? 1 : 0,
            flexShrink: on ? 1 : 0,
            minWidth: px(0),
            padding: insets(0, on ? 10 : 0),
          },
          corners: corners(15, 'round'),
          material: new SolidMaterial(
            on ? colorToken(CATEGORY_COLORS[one]) : colorToken('textPrimary', 0.07),
          ),
          states: on
            ? {}
            : { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.12)) } },
        }}
      >
        <KgxIcon
          icon={CATEGORY_SIGNS[one]}
          size={17}
          color={colorToken(on ? 'accentForeground' : 'textSecondary')}
        />
        {on && (
          <Text
            size={12.5}
            weight={600}
            style={{ typography: { truncate: true, color: colorToken('accentForeground') } }}
          >
            {name}
          </Text>
        )}
        {unread > 0 && (
          <Box
            style={{
              layout: {
                position: 'absolute',
                width: px(7),
                height: px(7),
                inset: { right: px(6), top: px(5) },
              },
              corners: corners(4, 'round'),
              material: new SolidMaterial(colorToken(CATEGORY_COLORS[one])),
            }}
          />
        )}
      </Pressable>
    );
  };
  return (
    <Row
      role="tablist"
      ariaLabel={t('Categories')}
      gapPx={6}
      align="center"
      style={{ layout: { width: pct(100), padding: insets(0, 12, 8, 12), flexShrink: 0 } }}
    >
      {ALL.map(chip)}
    </Row>
  );
}

/** The conversations of the open place. */
export function MessageList({
  session,
  rows,
  now,
  here,
  width,
}: {
  readonly session: MailSession;
  readonly rows: readonly MailRow[];
  readonly now: number;
  readonly here: boolean;
  readonly width: number;
}): React.ReactElement {
  const t = useTranslation();
  const library = useMail(session);
  const { chosen, query } = useLook(session);
  const { place, filters, category } = library.preferences;
  const looks = asks(query);
  return (
    <Box
      style={{
        layout: {
          display: 'flex',
          direction: 'column',
          flexGrow: 1,
          minHeight: px(0),
          width: pct(100),
        },
      }}
    >
      {!looks && hasCategories(library, place) && (
        <Categories session={session} now={now} width={width} />
      )}
      {filters.length > 0 && (
        <Pressable
          ariaLabel={t('Clear Filters')}
          onActivate={() => session.prefer({ filters: [] })}
          style={{ layout: { padding: insets(0, 14, 8, 14), width: pct(100), flexShrink: 0 } }}
        >
          <Text size={11.5} style={{ typography: { truncate: true, color: colorToken('accent') } }}>
            {t('Filter by: {filters}', {
              filters: filters.map((one) => t(FILTER_NAMES[one])).join(', '),
            })}
          </Text>
        </Pressable>
      )}
      {rows.length === 0 ? (
        <Nothing>
          {t(looks ? 'No Results' : filters.length > 0 ? 'No Filtered Messages' : 'No Messages')}
        </Nothing>
      ) : (
        <VirtualList
          items={rows}
          getKey={({ id }) => id}
          rowHeight={rowHeight(library.preferences)}
          gapPx={2}
          paddingTopPx={2}
          paddingBottomPx={12}
          resetKey={`${place} ${category} ${query.text}`}
          ariaLabel={t('Messages')}
          style={{ layout: { flexGrow: 1, minHeight: px(0), width: pct(100) } }}
          renderItem={(row) => (
            <Box style={{ layout: { padding: insets(0, 8), width: pct(100), height: pct(100) } }}>
              <MessageRow
                session={session}
                library={library}
                row={row}
                now={now}
                on={chosen.includes(row.id)}
                here={here}
              />
            </Box>
          )}
        />
      )}
    </Box>
  );
}
