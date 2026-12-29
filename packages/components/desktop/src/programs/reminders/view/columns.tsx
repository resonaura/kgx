/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { Box, KgxIcon, Pressable, ScrollView, Text } from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import type { ReminderList } from '../library/types.js';
import type { Part } from '../library/view.js';
import type { RemindersSession } from '../session.js';
import { Adder } from './adder.js';
import { SectionTools, usePartName } from './list.js';
import { Drop, useLook } from './parts.js';
import { ReminderRow } from './row.js';

const COLUMN = 268;

/** The sections of a list beside each other. Reminders are pulled from one to another. */
export function Columns({
  session,
  parts,
  list,
  now,
}: {
  readonly session: RemindersSession;
  readonly parts: readonly Part[];
  readonly list: ReminderList;
  readonly now: number;
}): React.ReactElement {
  const t = useTranslation();
  const nameOf = usePartName(now);
  const { adding } = useLook(session);
  // What scrolls sideways has no height of its own to fill.
  const [height, setHeight] = React.useState(0);
  return (
    <Box
      onLayout={(size) => setHeight(size.height)}
      style={{ layout: { flexGrow: 1, minHeight: px(0), width: pct(100) } }}
    >
      <ScrollView
        orientation="horizontal"
        ariaLabel={t('Columns')}
        style={{ layout: { width: pct(100), height: pct(100) } }}
      >
        <Box
          style={{
            layout: {
              display: 'flex',
              direction: 'row',
              alignItems: 'stretch',
              gap: px(12),
              height: px(height),
              padding: insets(4, 16, 16, 16),
            },
          }}
        >
          {parts.map((part) => {
            const name = nameOf(part) || t('Others');
            const top = part.reminders.filter(({ parent }) => parent === null);
            const section = part.id === '' ? null : part.id;
            return (
              <Drop
                key={part.id}
                id={`column ${part.id}`}
                onDrop={(ids) => session.move(ids, { list: list.id, section, before: null })}
              >
                <Box
                  role="list"
                  ariaLabel={name}
                  style={{
                    layout: {
                      display: 'flex',
                      direction: 'column',
                      width: px(COLUMN),
                      flexGrow: 1,
                      minHeight: px(0),
                    },
                    corners: corners(16, 'superellipse', 1.4),
                    material: new SolidMaterial(colorToken('textPrimary', 0.045)),
                  }}
                >
                  <Box
                    style={{
                      layout: {
                        display: 'flex',
                        direction: 'row',
                        alignItems: 'center',
                        gap: px(6),
                        padding: insets(10, 8, 6, 13),
                        flexShrink: 0,
                      },
                    }}
                  >
                    <Text
                      size={13}
                      weight={700}
                      style={{
                        layout: { flexShrink: 1, minWidth: px(0) },
                        typography: { truncate: true },
                      }}
                    >
                      {name}
                    </Text>
                    <Text size={12} tone="muted" style={{ layout: { flexGrow: 1 } }}>
                      {String(top.length)}
                    </Text>
                    <SectionTools session={session} list={list} part={part} />
                  </Box>
                  <ScrollView
                    ariaLabel={name}
                    style={{ layout: { flexGrow: 1, minHeight: px(0), width: pct(100) } }}
                  >
                    <Box
                      style={{
                        layout: {
                          display: 'flex',
                          direction: 'column',
                          gap: px(7),
                          padding: insets(2, 8, 8, 8),
                          minHeight: pct(100),
                        },
                      }}
                    >
                      {top.map((reminder) => (
                        <Drop
                          key={reminder.id}
                          id={`row ${reminder.id}`}
                          mark="above"
                          onDrop={(ids) =>
                            session.move(ids, { list: list.id, section, before: reminder.id })
                          }
                        >
                          <ReminderRow
                            card
                            session={session}
                            reminder={reminder}
                            now={now}
                            inner={false}
                          />
                        </Drop>
                      ))}
                      {adding === part.id && (
                        <Adder card session={session} section={part.id} now={now} />
                      )}
                    </Box>
                  </ScrollView>
                </Box>
              </Drop>
            );
          })}
          <Pressable
            ariaLabel={t('Add Section')}
            onActivate={() =>
              session.set({ dialog: { kind: 'section', list: list.id, section: null } })
            }
            style={{
              layout: {
                display: 'flex',
                direction: 'row',
                alignItems: 'center',
                alignSelf: 'start',
                gap: px(6),
                height: px(38),
                padding: insets(0, 14),
                flexShrink: 0,
              },
              corners: corners(14, 'superellipse', 1.4),
              material: new SolidMaterial(colorToken('textPrimary', 0.045)),
            }}
          >
            <KgxIcon name="plus" size={14} color={colorToken('textSecondary')} />
            <Text size={13} tone="secondary">
              {t('Add Section')}
            </Text>
          </Pressable>
        </Box>
      </ScrollView>
    </Box>
  );
}
