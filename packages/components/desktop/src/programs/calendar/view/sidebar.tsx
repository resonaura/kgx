/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { Box, ContextMenu, KgxIcon, Pressable, Row, Spinner, Stack, Text } from '@kgx/ui';
import type { CalendarList } from '../library/types.js';
import { listMenu } from '../menus.js';
import type { CalendarSession } from '../session.js';
import { Glance } from './glance.js';
import { Swatch, useCalendar } from './parts.js';
import { useTranslation, useLocalize, localizeMenu } from '../../../locale/i18n.js';

function CalendarRow({
  session,
  list,
  readOnly,
}: {
  readonly session: CalendarSession;
  readonly list: CalendarList;
  readonly readOnly: boolean;
}) {
  const localize = useLocalize();
  return (
    <ContextMenu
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
        {readOnly && <KgxIcon name="link" size={11} color={colorToken('textMuted')} />}
      </Pressable>
    </ContextMenu>
  );
}

/** The calendars grouped by local vs connected accounts (Google, iCloud, CalDAV, webcal). */
export function Lists({ session }: { readonly session: CalendarSession }) {
  const t = useTranslation();
  const { lists } = useCalendar(session);
  const syncState = React.useSyncExternalStore(
    session.sync.state.subscribe,
    session.sync.state.state,
    session.sync.state.state,
  );

  const remoteIds = new Set(
    syncState.accounts.flatMap((acc) => acc.calendars.map((c) => c.listId)),
  );
  const localLists = lists.filter((l) => !remoteIds.has(l.id));
  const listById = new Map(lists.map((l) => [l.id, l]));

  return (
    <Stack
      role="group"
      ariaLabel={t('Calendars')}
      style={{ layout: { width: pct(100), height: pct(100), justifyContent: 'between' } }}
    >
      <Box style={{ layout: { width: pct(100), flexGrow: 1, overflowY: 'auto' } }}>
        {localLists.length > 0 && (
          <>
            <Text
              size={11}
              weight={600}
              tone="muted"
              style={{ layout: { padding: insets(14, 10, 4, 10) } }}
            >
              {t('On This Computer')}
            </Text>
            {localLists.map((list) => (
              <CalendarRow key={list.id} session={session} list={list} readOnly={false} />
            ))}
          </>
        )}

        {syncState.accounts.map((acc) => {
          const accLists = acc.calendars
            .map((ref) => ({ ref, list: listById.get(ref.listId) }))
            .filter((entry): entry is { ref: typeof entry.ref; list: CalendarList } =>
              Boolean(entry.list),
            );
          if (accLists.length === 0) return null;
          return (
            <Box key={acc.id} style={{ layout: { width: pct(100) } }}>
              <Row
                justify="between"
                align="center"
                style={{ layout: { padding: insets(12, 10, 4, 10), width: pct(100) } }}
              >
                <Text
                  size={11}
                  weight={600}
                  tone={acc.syncState === 'error' ? 'critical' : 'muted'}
                  style={{
                    layout: { flexGrow: 1, minWidth: px(0) },
                    typography: { truncate: true },
                  }}
                >
                  {acc.label}
                </Text>
                {acc.syncState === 'syncing' ? (
                  <Spinner size="sm" />
                ) : (
                  <Pressable
                    ariaLabel={t('Sync Now')}
                    onActivate={() => void session.sync.syncAccount(acc.id)}
                    style={{
                      layout: {
                        width: px(18),
                        height: px(18),
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      },
                      corners: corners(5),
                      cursor: 'pointer',
                    }}
                  >
                    <KgxIcon
                      name={acc.syncState === 'error' ? 'warning' : 'refresh'}
                      size={11}
                      color={
                        acc.syncState === 'error' ? colorToken('critical') : colorToken('textMuted')
                      }
                    />
                  </Pressable>
                )}
              </Row>
              {accLists.map(({ ref, list }) => (
                <CalendarRow key={list.id} session={session} list={list} readOnly={ref.readOnly} />
              ))}
            </Box>
          );
        })}
      </Box>

      <Glance session={session} />
      <Box
        style={{
          layout: { width: pct(100), padding: insets(8, 8, 10, 8), flexShrink: 0 },
          border: {
            width: 0,
            style: 'solid',
            color: colorToken('borderSubtle'),
            sides: { top: { width: 1, color: colorToken('borderSubtle') } },
          },
        }}
      >
        <Pressable
          ariaLabel={t('Add Account…')}
          onActivate={() => session.openAccounts('google', 'add')}
          style={{
            layout: {
              display: 'flex',
              direction: 'row',
              alignItems: 'center',
              gap: px(6),
              width: pct(100),
              padding: insets(6, 8),
            },
            corners: corners(8, 'superellipse', 1.4),
            cursor: 'pointer',
            states: { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.06)) } },
          }}
        >
          <KgxIcon name="plus" size={13} color={colorToken('accent')} />
          <Text size={12} weight={600} tone="accent" style={{ typography: { truncate: true } }}>
            {t('Add Account…')}
          </Text>
        </Pressable>
      </Box>
    </Stack>
  );
}
