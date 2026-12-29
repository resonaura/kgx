/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { ActionMenu, Box, KgxIcon, Pressable, Row, ScrollView, Text } from '@kgx/ui';
import { localizeMenu, useLocalize, useTranslation } from '../../../locale/i18n.js';
import { useSystemTimeLocale } from '../../../locale/system.js';
import { say } from '../../calendar/library/words.js';
import type { ReminderList } from '../library/types.js';
import type { Part } from '../library/view.js';
import { canAdd } from '../menus.js';
import type { RemindersSession } from '../session.js';
import { Adder } from './adder.js';
import { dayWords, Drop, Heading, sectionName, useLook, type Translate } from './parts.js';
import { ReminderRow } from './row.js';

export function usePartName(now: number): (part: Part) => string {
  const t: Translate = useTranslation();
  const localize = useLocalize();
  const system = useSystemTimeLocale();
  return ({ id, head }) => {
    switch (head.kind) {
      case 'day':
        return dayWords(head.wall, now, t, system);
      case 'month':
        return say(head.wall, { month: 'long', year: 'numeric' }, system);
      case 'list':
        return localize(head.list.name);
      case 'section':
        return sectionName({ id, name: head.name }, t);
      case 'word':
        return t(head.word);
      default:
        return '';
    }
  };
}

/** What can be done with a section, and a plus to write in it. */
export function SectionTools({
  session,
  list,
  part,
}: {
  readonly session: RemindersSession;
  readonly list: ReminderList;
  readonly part: Part;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const [open, setOpen] = React.useState(false);
  const small = (label: string, icon: string, action: () => void): React.ReactElement => (
    <Pressable
      ariaLabel={label}
      title={label}
      onActivate={action}
      style={{
        layout: {
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: px(24),
          height: px(22),
        },
        corners: corners(7, 'round'),
        material: new SolidMaterial(transparentColor),
        states: { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.08)) } },
      }}
    >
      <KgxIcon name={icon} size={14} color={colorToken('textSecondary')} />
    </Pressable>
  );
  return (
    <Row gapPx={2} align="center">
      {part.head.kind === 'section' && (
        <ActionMenu
          open={open}
          onOpenChange={setOpen}
          aria-label={t('Section')}
          items={localizeMenu(
            [
              {
                label: 'Rename…',
                onSelect: () =>
                  session.set({ dialog: { kind: 'section', list: list.id, section: part.id } }),
              },
              {
                label: 'Delete Section',
                destructive: true,
                onSelect: () => session.removeSection(list.id, part.id),
              },
            ],
            localize,
          )}
          trigger={small(t('Section'), 'more-horizontal', () => setOpen(!open))}
        />
      )}
      {small(t('Add Reminder'), 'plus', () => session.set({ adding: part.id }))}
    </Row>
  );
}

/** Reminders below each other, under their headings. */
export function ReminderListView({
  session,
  parts,
  list,
  now,
}: {
  readonly session: RemindersSession;
  readonly parts: readonly Part[];
  /** The list that is open, when it is one of the person's own. */
  readonly list: ReminderList | undefined;
  readonly now: number;
}): React.ReactElement {
  const t = useTranslation();
  const nameOf = usePartName(now);
  const { adding, query, tags } = useLook(session);
  const plain = list !== undefined && !list.rules && query === '' && tags.length === 0;
  const own = plain ? list : undefined;
  const empty = parts.every(({ reminders }) => reminders.length === 0);
  return (
    <ScrollView
      ariaLabel={t('Reminders')}
      style={{ layout: { flexGrow: 1, minHeight: px(0), width: pct(100) } }}
    >
      <Box
        // A press beside the reminders lets go of what is chosen.
        onPointerDownEvent={({ rect, clientY }) => {
          if (clientY - rect.top > rect.height - 120) session.set({ chosen: [] });
        }}
        style={{ layout: { padding: insets(0, 6, 120, 6), width: pct(100) } }}
      >
        {!own && adding !== null && <Adder session={session} section="" now={now} />}
        {parts.map((part) => (
          <Box key={part.id} role="list" ariaLabel={nameOf(part) || t('Reminders')}>
            {part.head.kind !== 'none' && (
              <Drop
                id={`head ${part.id}`}
                onDrop={(ids) => {
                  if (own) session.move(ids, { list: own.id, section: part.id, before: null });
                  else if (part.head.kind === 'day') session.schedule(ids, part.head.wall);
                  else if (part.head.kind === 'list')
                    session.move(ids, { list: part.head.list.id, section: null, before: null });
                }}
              >
                <Heading
                  {...(part.head.kind === 'list' ? { color: part.head.list.color } : {})}
                  trailing={own && <SectionTools session={session} list={own} part={part} />}
                >
                  {nameOf(part)}
                </Heading>
              </Drop>
            )}
            {part.reminders.map((reminder) => {
              const inner = part.reminders.some(({ id }) => id === reminder.parent);
              const row = (
                <ReminderRow session={session} reminder={reminder} now={now} inner={inner} />
              );
              return own && !inner ? (
                <Drop
                  key={reminder.id}
                  id={`row ${reminder.id}`}
                  mark="above"
                  onDrop={(ids) =>
                    session.move(ids, {
                      list: own.id,
                      section: part.id === '' ? null : part.id,
                      before: reminder.id,
                    })
                  }
                >
                  {row}
                </Drop>
              ) : (
                <React.Fragment key={reminder.id}>{row}</React.Fragment>
              );
            })}
            {own && adding === part.id && <Adder session={session} section={part.id} now={now} />}
          </Box>
        ))}
        {empty && adding === null && (
          <Box style={{ layout: { padding: insets(80, 20) } }}>
            <Text size={15} tone="muted" style={{ typography: { align: 'center' } }}>
              {t(query === '' ? 'No Reminders' : 'Nothing found')}
            </Text>
          </Box>
        )}
        {adding === null && canAdd(session) && query === '' && (
          <Pressable
            ariaLabel={t('New Reminder')}
            onActivate={() => session.set({ adding: '' })}
            style={{
              layout: {
                display: 'flex',
                direction: 'row',
                alignItems: 'center',
                gap: px(10),
                margin: insets(8, 0, 0, 0),
                padding: insets(7, 12),
              },
              corners: corners(8, 'superellipse', 1.4),
              states: { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.05)) } },
            }}
          >
            <KgxIcon name="plus" size={16} color={colorToken('textMuted')} />
            <Text size={13} tone="muted">
              {t('New Reminder')}
            </Text>
          </Pressable>
        )}
      </Box>
    </ScrollView>
  );
}
