/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { Box, KgxIcon, Pressable, Row, Text, TextInput } from '@kgx/ui';
import { useTranslation, type Message } from '../../../locale/i18n.js';
import { useSystemTimeLocale } from '../../../locale/system.js';
import { ruleWords } from '../../calendar/library/words.js';
import { DAY, dayOf } from '../../calendar/time/zone.js';
import { SIGNS } from '../icons.js';
import { writeDue } from '../library/due.js';
import { readLine } from '../library/phrase.js';
import { weekendOf } from '../menus.js';
import type { RemindersSession } from '../session.js';
import { dueWords } from './parts.js';
import { TITLE } from './row.js';

function Chip({
  label,
  icon,
  on,
  onDown,
  onPress,
}: {
  readonly label: string;
  readonly icon?: React.ReactNode;
  readonly on: boolean;
  /** The field is about to lose the keys to it. */
  readonly onDown: () => void;
  readonly onPress: () => void;
}): React.ReactElement {
  return (
    <Pressable
      ariaLabel={label}
      ariaPressed={on}
      onPointerDown={onDown}
      onActivate={onPress}
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          gap: px(5),
          height: px(24),
          padding: insets(0, 10),
        },
        corners: corners(99, 'round'),
        material: new SolidMaterial(
          on ? colorToken('accent', 0.2) : colorToken('textPrimary', 0.07),
        ),
      }}
    >
      {icon}
      <Text size={12} weight={500} tone={on ? 'accent' : 'secondary'}>
        {label}
      </Text>
    </Pressable>
  );
}

/** A line for a new reminder. What it says of a time is shown, and one press leaves it out. */
export function Adder({
  session,
  section,
  now,
  card = false,
}: {
  readonly session: RemindersSession;
  readonly section: string;
  readonly now: number;
  readonly card?: boolean;
}): React.ReactElement {
  const t = useTranslation();
  const system = useSystemTimeLocale();
  const [text, setText] = React.useState('');
  const [plain, setPlain] = React.useState(false);
  /** A day that was pressed; the words of the line come before it. */
  const [day, setDay] = React.useState<string | null>(null);
  const [flagged, setFlagged] = React.useState(false);
  const read = React.useMemo(() => readLine(text, now), [text, now]);
  const timed = read.due !== null;
  const today = dayOf(now);
  const days: readonly (readonly [Message, number])[] = [
    ['Today', today],
    ['Tomorrow', today + DAY],
    ['This Weekend', weekendOf(today)],
  ];

  const write = (): boolean => {
    const id = session.add(text, section === '' ? null : section, plain);
    if (id === null) return false;
    if ((day !== null && (plain || !timed)) || flagged)
      session.change(id, {
        ...(day !== null && (plain || !timed) ? { due: day } : {}),
        ...(flagged ? { flagged } : {}),
      });
    setText('');
    setPlain(false);
    setDay(null);
    setFlagged(false);
    return true;
  };
  const latest = React.useRef(write);
  latest.current = write;
  const field = React.useRef<unknown>(null);
  const pressing = React.useRef(false);
  const hold = (): void => {
    pressing.current = true;
  };
  /** After a chip the person writes on. */
  const press = (action: () => void) => () => {
    action();
    pressing.current = false;
    const node = field.current;
    if (typeof node === 'object' && node !== null && 'focus' in node)
      if (typeof node.focus === 'function') node.focus();
  };

  return (
    <Box
      style={{
        layout: {
          display: 'flex',
          direction: 'column',
          gap: px(7),
          width: pct(100),
          padding: card ? insets(9, 10) : insets(7, 12, 9, 12),
        },
        corners: corners(12, 'superellipse', 1.4),
        material: new SolidMaterial(card ? colorToken('surfaceElevated') : transparentColor),
      }}
    >
      <Row gapPx={10} align="center">
        <Box
          style={{
            layout: { width: px(18), height: px(18), flexShrink: 0 },
            corners: corners(99, 'round'),
            border: { width: 1.5, style: 'dashed', color: colorToken('textMuted') },
          }}
        />
        <Box style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
          <TextInput
            autoFocus
            inputRef={field}
            ariaLabel={t('New Reminder')}
            placeholder={t('For example: buy milk tomorrow at 6 pm')}
            value={text}
            onChange={setText}
            onSubmit={() => {
              if (!latest.current()) session.set({ adding: null });
            }}
            onBlur={() => {
              if (pressing.current) return;
              // What was written is not lost when the person goes on to something else.
              latest.current();
              if (session.view.state().adding === section) session.set({ adding: null });
            }}
            onKeyDown={(event) => {
              event.stopPropagation();
              if (event.key !== 'Escape') return;
              event.preventDefault();
              setText('');
              latest.current = () => false;
              session.set({ adding: null });
            }}
            style={{
              layout: { width: pct(100), padding: insets(0) },
              typography: { size: TITLE.size, lineHeight: TITLE.lineHeight },
              material: new SolidMaterial(transparentColor),
              border: { width: 0, style: 'none', color: transparentColor },
            }}
          />
        </Box>
      </Row>
      <Row wrap gapPx={6} align="center" style={{ layout: { padding: insets(0, 0, 0, 28) } }}>
        {timed && read.due !== null ? (
          <Chip
            icon={<KgxIcon name="calendar" size={13} />}
            label={dueWords(read.due, now, t, system)}
            on={!plain}
            onDown={hold}
            onPress={press(() => setPlain(!plain))}
          />
        ) : (
          days.map(([name, wall]) => {
            const due = writeDue(wall, true);
            return (
              <Chip
                key={name}
                label={t(name)}
                on={day === due}
                onDown={hold}
                onPress={press(() => setDay(day === due ? null : due))}
              />
            );
          })
        )}
        {read.rule && (
          <Chip
            icon={<KgxIcon icon={SIGNS.repeat} size={13} />}
            label={ruleWords(read.rule, system)}
            on={!plain}
            onDown={hold}
            onPress={press(() => setPlain(!plain))}
          />
        )}
        {read.tags.map((tag) => (
          <Text key={tag} size={12} tone="accent">
            {`#${tag}`}
          </Text>
        ))}
        <Chip
          icon={<KgxIcon icon={SIGNS.flag} size={13} />}
          label={t('Flag')}
          on={flagged}
          onDown={hold}
          onPress={press(() => setFlagged(!flagged))}
        />
      </Row>
    </Box>
  );
}
