/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { Box, KgxIcon, Pressable, Text, VirtualList } from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import type { Column, InfoItem } from '../model.js';
import { SECTION_NAMES } from '../names.js';
import type { InfoSession } from '../session.js';
import type { Words } from '../words.js';
import { useLook, useWords } from './parts.js';

const ROW = 24;
/** What is left for the name at least; columns that do not fit beside it are left out. */
const NAME = 170;

function Head({
  session,
  column,
}: {
  readonly session: InfoSession;
  readonly column: { readonly id: string; readonly label: string; readonly width?: number };
}): React.ReactElement {
  const { sort } = useLook(session);
  const { id, label, width } = column;
  const on = sort?.column === id;
  return (
    <Pressable
      ariaLabel={label}
      ariaSelected={on}
      onActivate={() => session.sortBy(id)}
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          gap: px(3),
          height: px(26),
          padding: insets(0),
          ...(width === undefined
            ? { flexGrow: 1, width: px(0) }
            : { width: px(width), flexShrink: 0 }),
        },
      }}
    >
      <Text
        size={11}
        weight={600}
        tone={on ? 'primary' : 'muted'}
        style={{ typography: { truncate: true } }}
      >
        {label}
      </Text>
      {on && (
        <KgxIcon name={sort?.down ? 'chevron-down' : 'chevron-up'} size={11} strokeWidth={2.4} />
      )}
    </Pressable>
  );
}

const Row = React.memo(function Row({
  session,
  item,
  columns,
  words,
  on,
  odd,
}: {
  readonly session: InfoSession;
  readonly item: InfoItem;
  readonly columns: readonly Column[];
  readonly words: Words;
  readonly on: boolean;
  readonly odd: boolean;
}): React.ReactElement {
  const name = words.value(item.name);
  return (
    <Pressable
      ariaLabel={name}
      ariaSelected={on}
      tabIndex={-1}
      onActivate={() => session.set({ item: item.id })}
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          gap: px(10),
          width: pct(100),
          height: px(ROW),
          padding: insets(0, 10, 0, 10 + (item.depth ?? 0) * 16),
        },
        corners: corners(6, 'round'),
        material: new SolidMaterial(
          on
            ? colorToken('accent', 0.32)
            : odd
              ? colorToken('textPrimary', 0.03)
              : transparentColor,
        ),
      }}
    >
      <Text
        size={12}
        style={{
          layout: { flexGrow: 1, width: px(0) },
          typography: { truncate: true, align: 'left' },
        }}
      >
        {name}
      </Text>
      {columns.map(({ id, width }) => (
        <Text
          key={id}
          size={12}
          tone="secondary"
          style={{
            layout: { width: px(width), flexShrink: 0 },
            typography: { truncate: true, align: 'left', tabularNums: true },
          }}
        >
          {words.value(item.cells?.[id]) || '—'}
        </Text>
      ))}
    </Pressable>
  );
});

/** What a section has, in a table that is sorted by its heads. */
export function Items({
  session,
  width,
  height,
}: {
  readonly session: InfoSession;
  readonly width: number;
  readonly height: number;
}): React.ReactElement {
  const t = useTranslation();
  const words = useWords();
  const { section } = useLook(session);
  const { table, items, item } = session;
  const columns = React.useMemo(() => {
    let room = width - NAME - 40;
    return (table?.columns ?? []).filter(({ width: one }) => {
      room -= one + 10;
      return room >= 0;
    });
  }, [table, width]);
  return (
    <Box
      style={{
        layout: {
          display: 'flex',
          direction: 'column',
          width: pct(100),
          height: px(height),
          flexShrink: 0,
        },
      }}
    >
      <Box
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            gap: px(10),
            width: pct(100),
            height: px(27),
            flexShrink: 0,
            padding: insets(0, 18),
          },
          border: {
            width: 0,
            color: colorToken('border'),
            sides: { bottom: { width: 1, color: colorToken('border') } },
          },
        }}
      >
        <Head session={session} column={{ id: 'name', label: t('Name') }} />
        {columns.map(({ id, label, width: wide }) => (
          <Head key={id} session={session} column={{ id, label: t(label), width: wide }} />
        ))}
      </Box>
      <VirtualList<InfoItem>
        items={items}
        getKey={({ id }) => id}
        rowHeight={ROW}
        overscan={6}
        paddingTopPx={4}
        paddingBottomPx={6}
        resetKey={section}
        ariaLabel={t(SECTION_NAMES[section])}
        style={{ layout: { flexGrow: 1, height: px(0), padding: insets(0, 8) } }}
        renderItem={(one, at) => (
          <Row
            session={session}
            item={one}
            columns={columns}
            words={words}
            on={one === item}
            odd={at % 2 === 1}
          />
        )}
      />
    </Box>
  );
}
