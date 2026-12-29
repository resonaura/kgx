/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { Box, ContextMenu, Image, KgxIcon, Pressable, Row, Text, TextInput } from '@kgx/ui';
import { localizeMenu, useLocalize, useTranslation } from '../../../locale/i18n.js';
import { useSystemTimeLocale } from '../../../locale/system.js';
import { ruleWords } from '../../calendar/library/words.js';
import { isLink } from '../../notes/library/read.js';
import { SIGNS } from '../icons.js';
import { listOf } from '../library/change.js';
import { isOverdue } from '../library/due.js';
import type { Color, Reminder } from '../library/types.js';
import { PRIORITY_NAMES, reminderMenu } from '../menus.js';
import type { RemindersSession } from '../session.js';
import { dueWords, PullContext, useLook, useReminders } from './parts.js';

export const TITLE = { size: 13.5, lineHeight: 1.4 } as const;

/** The round box that says whether it is done. */
export function Tick({
  done,
  color,
  label,
  onPress,
  size = 18,
}: {
  readonly done: boolean;
  readonly color: Color;
  readonly label: string;
  readonly onPress: () => void;
  readonly size?: number;
}): React.ReactElement {
  return (
    <Pressable
      role="checkbox"
      ariaChecked={done}
      ariaLabel={label}
      onActivate={onPress}
      style={{
        layout: {
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: px(size),
          height: px(size),
          flexShrink: 0,
        },
        corners: corners(99, 'round'),
        material: new SolidMaterial(transparentColor),
        border: { width: 1.5, style: 'solid', color: colorToken(done ? color : 'textMuted') },
        states: { hover: { border: { width: 1.5, style: 'solid', color: colorToken(color) } } },
      }}
    >
      {done && (
        <Box
          style={{
            layout: { width: px(size - 7), height: px(size - 7) },
            corners: corners(99, 'round'),
            material: new SolidMaterial(colorToken(color)),
          }}
        />
      )}
    </Pressable>
  );
}

function Facts({
  reminder,
  now,
}: {
  readonly reminder: Reminder;
  readonly now: number;
}): React.ReactElement | null {
  const t = useTranslation();
  const system = useSystemTimeLocale();
  const { due, rule, spot, tags, done } = reminder;
  if (due === null && !spot && tags.length === 0) return null;
  const late = isOverdue(reminder, now);
  const muted = (text: string, tone: 'muted' | 'critical' = 'muted') => (
    <Text size={12} tone={tone}>
      {text}
    </Text>
  );
  return (
    <Row wrap gapPx={8} align="center">
      {due !== null &&
        muted(dueWords(due, now, t, system), late && done === null ? 'critical' : 'muted')}
      {rule && (
        <Row gapPx={3} align="center">
          <KgxIcon icon={SIGNS.repeat} size={12} color={colorToken('textMuted')} />
          {muted(ruleWords(rule, system))}
        </Row>
      )}
      {spot && (
        <Row gapPx={3} align="center">
          <KgxIcon icon={SIGNS.spot} size={12} color={colorToken('textMuted')} />
          {muted(
            t(spot.when === 'arriving' ? 'Arriving: {place}' : 'Leaving: {place}', {
              place: spot.name,
            }),
          )}
        </Row>
      )}
      {tags.map((tag) => (
        <Text key={tag} size={12} tone="accent">
          {`#${tag}`}
        </Text>
      ))}
    </Row>
  );
}

/** The name while it is written. What was written is kept when the field is left. */
function TitleField({
  session,
  reminder,
}: {
  readonly session: RemindersSession;
  readonly reminder: Reminder;
}): React.ReactElement {
  const t = useTranslation();
  const [text, setText] = React.useState(reminder.title);
  const left = React.useRef(false);
  const end = (save: boolean): void => {
    if (left.current) return;
    left.current = true;
    session.rename(reminder.id, save ? text : reminder.title);
  };
  return (
    <TextInput
      autoFocus
      ariaLabel={t('Title')}
      value={text}
      onChange={setText}
      onBlur={() => end(true)}
      onSubmit={() => end(true)}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === 'Escape') {
          event.preventDefault();
          end(false);
        } else if (event.key === 'Tab') {
          event.preventDefault();
          end(true);
          session.indent(reminder.id, !event.shiftKey);
          session.set({ writing: reminder.id });
        }
      }}
      style={{
        layout: { width: pct(100), padding: insets(0) },
        typography: { size: TITLE.size, lineHeight: TITLE.lineHeight },
        material: new SolidMaterial(transparentColor),
        border: { width: 0, style: 'none', color: transparentColor },
      }}
    />
  );
}

/** One reminder. */
export const ReminderRow = React.memo(function ReminderRow({
  session,
  reminder,
  now,
  inner,
  card = false,
}: {
  readonly session: RemindersSession;
  readonly reminder: Reminder;
  readonly now: number;
  /** It stands under the one that it is a step of. */
  readonly inner: boolean;
  /** It is a card in a column. */
  readonly card?: boolean;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const library = useReminders(session);
  const { chosen, writing, about } = useLook(session);
  const { take, ids: pulled } = React.useContext(PullContext);
  const [near, setNear] = React.useState(false);
  const { id, title, notes, url, flagged, priority, image, done } = reminder;
  const color = listOf(library, reminder.list)?.color ?? 'hueBlue';
  const on = chosen.includes(id);
  const picked = on ? library.reminders.filter((one) => chosen.includes(one.id)) : [reminder];
  const steps = card ? library.reminders.filter(({ parent }) => parent === id) : [];

  return (
    <ContextMenu
      aria-label={title}
      items={localizeMenu(reminderMenu(session, picked), localize)}
      style={{ layout: { width: pct(100) } }}
    >
      <Box
        role="listitem"
        ariaLabel={title}
        ariaSelected={on}
        dataKind="reminder"
        onPointerEnter={() => setNear(true)}
        onPointerLeave={() => setNear(false)}
        onPointerDownEvent={(event) => {
          if (event.button !== 0 || event.fromControl) return;
          const many = event.metaKey === true || event.ctrlKey === true || event.shiftKey === true;
          const next = many
            ? on
              ? chosen.filter((one) => one !== id)
              : [...chosen, id]
            : on
              ? chosen
              : [id];
          session.set({ chosen: next });
          take(next.includes(id) ? next : [id], event);
        }}
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'start',
            gap: px(10),
            width: pct(100),
            padding: card ? insets(9, 10) : insets(7, 12, 7, inner ? 40 : 12),
          },
          corners: corners(card ? 12 : 8, 'superellipse', 1.4),
          material: new SolidMaterial(
            on
              ? colorToken('selectionHighlight')
              : card
                ? colorToken('surfaceElevated')
                : transparentColor,
          ),
          opacity: pulled.includes(id) ? 0.45 : 1,
        }}
      >
        <Tick
          done={done !== null}
          color={color}
          label={t(done === null ? 'Mark as Completed' : 'Mark as Incomplete')}
          onPress={() => session.toggle(id)}
        />
        <Box
          style={{
            layout: {
              display: 'flex',
              direction: 'column',
              gap: px(2),
              flexGrow: 1,
              minWidth: px(0),
            },
          }}
        >
          {writing === id ? (
            <TitleField key={id} session={session} reminder={reminder} />
          ) : (
            // It is no button: the reminder can be pulled by its name too.
            <Box
              onPress={() => {
                if (pulled.length === 0) session.set({ chosen: [id], writing: id });
              }}
              style={{ layout: { width: pct(100) } }}
            >
              <Text
                size={TITLE.size}
                tone={done === null ? 'primary' : 'muted'}
                style={{
                  layout: { width: pct(100) },
                  typography: { lineHeight: TITLE.lineHeight, align: 'left' },
                }}
              >
                {priority > 0 && (
                  <Text
                    size={TITLE.size}
                    weight={600}
                    ariaLabel={localize(PRIORITY_NAMES[priority])}
                    style={{ typography: { color: colorToken(color) } }}
                  >
                    {`${'!'.repeat(priority)} `}
                  </Text>
                )}
                {title || t('New Reminder')}
              </Text>
            </Box>
          )}
          {notes !== '' && (
            <Text size={12} tone="muted" style={{ typography: { maxLines: card ? 2 : 3 } }}>
              {notes}
            </Text>
          )}
          <Facts reminder={reminder} now={now} />
          {isLink(url) && (
            <Pressable role="link" ariaLabel={url} onActivate={() => session.host.openLink(url)}>
              <Text size={12} tone="accent" style={{ typography: { truncate: true } }}>
                {url.replace(/^https?:\/\//, '')}
              </Text>
            </Pressable>
          )}
          {steps.length > 0 && (
            <Text size={12} tone="muted">
              {t('Subtasks: {done} of {count}', {
                done: steps.filter((one) => one.done !== null).length,
                count: steps.length,
              })}
            </Text>
          )}
        </Box>
        {image !== null && (
          <Box
            style={{
              layout: { width: px(38), height: px(38), flexShrink: 0, overflow: 'hidden' },
              corners: corners(8, 'superellipse', 1.4),
            }}
          >
            <Picture source={image} />
          </Box>
        )}
        {flagged && <KgxIcon icon={SIGNS.flagged} size={14} color={colorToken('hueOrange')} />}
        <Box style={{ opacity: near || on || about === id ? 1 : 0 }}>
          <Pressable
            ariaLabel={t('Show Details')}
            title={t('Show Details')}
            ariaExpanded={about === id}
            onActivate={() => session.set({ chosen: [id], about: about === id ? null : id })}
            style={{ layout: { width: px(18), height: px(18) }, corners: corners(99, 'round') }}
          >
            <KgxIcon name="info" size={17} color={colorToken('accent')} />
          </Pressable>
        </Box>
      </Box>
    </ContextMenu>
  );
});

export function Picture({ source }: { readonly source: string }): React.ReactElement {
  return (
    <Image
      src={source}
      ariaHidden
      objectFit="cover"
      style={{ layout: { width: pct(100), height: pct(100) } }}
    />
  );
}
