/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, mixColor, pct, px, SolidMaterial } from '@kgx/ir';
import {
  Box,
  Button,
  DateField,
  Form,
  Pressable,
  Picker,
  Row,
  ScrollView,
  Section,
  Stack,
  Text,
  TextArea,
  TimeField,
  Toggle,
} from '@kgx/ui';
import { localizeItems, useLocalize, useTranslation } from '../../../locale/i18n.js';
import { useSystemTimeLocale } from '../../../locale/system.js';
import { alarmWords } from '../../calendar/library/words.js';
import { dateOfWall, wallOfDate } from '../../calendar/session.js';
import { DAY, dayOf, HOUR, MINUTE } from '../../calendar/time/zone.js';
import { RuleFields } from '../../calendar/view/editor.js';
import { Line, Words } from '../../media/fields.js';
import { Tool } from '../../tools.js';
import { listOf } from '../library/change.js';
import { isDay, wallOf, writeDue } from '../library/due.js';
import { PRIORITIES, type Reminder } from '../library/types.js';
import { PRIORITY_NAMES } from '../menus.js';
import type { RemindersSession } from '../session.js';
import { useReminders } from './parts.js';
import { Picture, Tick } from './row.js';
import { SpotFields } from './spot.js';

export const INSPECTOR = 316;
const EARLY = [5, 10, 15, 30, 60, 120, 1440, 2880, 10_080];

/** Notes, which are written down when the person leaves them. */
function Notes({
  value,
  onKeep,
}: {
  readonly value: string;
  readonly onKeep: (value: string) => void;
}): React.ReactElement {
  const t = useTranslation();
  const [text, setText] = React.useState(value);
  React.useEffect(() => setText(value), [value]);
  return (
    <TextArea
      ariaLabel={t('Notes')}
      placeholder={t('Notes')}
      rows={3}
      value={text}
      onChange={setText}
      onBlur={() => {
        if (text !== value) onKeep(text);
      }}
      style={{
        layout: { width: pct(100), padding: insets(7, 10) },
        corners: corners(10, 'superellipse', 1.4),
        typography: { size: 13 },
      }}
    />
  );
}

function When({
  session,
  reminder,
}: {
  readonly session: RemindersSession;
  readonly reminder: Reminder;
}): React.ReactElement {
  const t = useTranslation();
  const system = useSystemTimeLocale();
  const { id, due, rule, early } = reminder;
  const wall = wallOf(reminder);
  const timed = due !== null && !isDay(due);
  const put = (next: number, day: boolean): void =>
    session.change(id, { due: writeDue(next, day) });
  const day = dayOf(wall ?? session.wall());
  return (
    <>
      <Section>
        <Toggle
          label={t('Date')}
          isOn={due !== null}
          onIsOnChange={(on) => (on ? put(day, true) : session.clearDue([id]))}
        />
        {wall !== null && (
          <DateField
            fullWidth
            aria-label={t('Date')}
            value={dateOfWall(wall)}
            onChange={(date) => date && put(dayOf(wallOfDate(date)) + (wall - day), !timed)}
          />
        )}
        <Toggle
          label={t('Time')}
          isOn={timed}
          onIsOnChange={(on) => {
            // The next whole hour, as nobody means the time that has just gone.
            const now = session.wall();
            const next = Math.ceil((now + MINUTE) / HOUR) * HOUR - dayOf(now);
            put(on ? day + (next % DAY) : day, !on);
          }}
        />
        {timed && wall !== null && (
          <TimeField
            fullWidth
            aria-label={t('Time')}
            hourCycle={system.is24HourTime ? 24 : 12}
            value={{
              hour: Math.floor((wall - day) / HOUR),
              minute: Math.floor(((wall - day) % HOUR) / MINUTE),
            }}
            onChange={(time) => time && put(day + time.hour * HOUR + time.minute * MINUTE, false)}
          />
        )}
      </Section>
      {wall !== null && (
        <>
          <RuleFields rule={rule} start={wall} onChange={(next) => session.repeat(id, next)} />
          <Section>
            <Picker
              label={t('Early Reminder')}
              selection={String(early ?? 'none')}
              options={[
                { value: 'none', label: t('None') },
                ...[...new Set([...EARLY, ...(early === null ? [] : [early])])]
                  .toSorted((a, b) => a - b)
                  .map((minutes) => ({
                    value: String(minutes),
                    label: alarmWords(minutes, system),
                  })),
              ]}
              onSelectionChange={(value) =>
                session.change(id, { early: value === 'none' ? null : Number(value) })
              }
            />
          </Section>
        </>
      )}
    </>
  );
}

function Steps({
  session,
  reminder,
}: {
  readonly session: RemindersSession;
  readonly reminder: Reminder;
}): React.ReactElement {
  const t = useTranslation();
  const library = useReminders(session);
  const steps = library.reminders
    .filter(({ parent }) => parent === reminder.id)
    .toSorted((a, b) => a.order - b.order);
  const color = listOf(library, reminder.list)?.color ?? 'hueBlue';
  const [made, setMade] = React.useState(0);
  return (
    <Stack gapPx={6}>
      <Text size={12} weight={600} tone="secondary">
        {t('Subtasks')}
      </Text>
      {steps.map((step) => (
        <Row key={step.id} gapPx={8} align="center">
          <Tick
            size={16}
            done={step.done !== null}
            color={color}
            label={step.title}
            onPress={() => session.toggle(step.id)}
          />
          <Box style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
            <Line
              value={step.title}
              label={t('Subtask')}
              onKeep={(title) => session.rename(step.id, title)}
            />
          </Box>
        </Row>
      ))}
      <Line
        key={`new ${made}`}
        value=""
        label={t('Add Subtask')}
        onKeep={(title) => {
          session.addStep(reminder.id, title);
          setMade(made + 1);
        }}
      />
    </Stack>
  );
}

/** All of a reminder. What is changed here is written down at once. */
export function Inspector({
  session,
  reminder,
  height,
}: {
  readonly session: RemindersSession;
  readonly reminder: Reminder;
  readonly height: number;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const { lists } = useReminders(session);
  const { id, title, notes, url, flagged, priority, tags, image, list, parent } = reminder;
  const close = (): void => session.set({ about: null });
  return (
    <Box
      role="dialog"
      ariaLabel={t('Details')}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        close();
      }}
      style={{
        layout: {
          position: 'absolute',
          zIndex: 5,
          inset: { top: px(58), right: px(14) },
          display: 'flex',
          direction: 'column',
          width: px(INSPECTOR),
          maxHeight: px(Math.max(240, height - 74)),
          overflow: 'hidden',
        },
        corners: corners(18, 'superellipse', 1.4),
        material: new SolidMaterial(
          mixColor(colorToken('canvas'), colorToken('textPrimary'), 0.04),
        ),
        border: { width: 1, style: 'solid', color: colorToken('border') },
        shadows: [{ offsetX: 0, offsetY: 8, blurRadius: 28, color: colorToken('shadow') }],
      }}
    >
      <Row
        justify="between"
        align="center"
        style={{ layout: { padding: insets(10, 10, 4, 16), flexShrink: 0 } }}
      >
        <Text size={14} weight={700}>
          {t('Details')}
        </Text>
        <Tool label={t('Close')} icon="close" action={close} />
      </Row>
      <ScrollView
        ariaLabel={t('Details')}
        style={{ layout: { flexGrow: 1, minHeight: px(0), width: pct(100) } }}
      >
        <Box style={{ layout: { padding: insets(4, 16, 18, 16) } }}>
          <Form>
            <Stack gapPx={8}>
              <Line
                value={title}
                label={t('Title')}
                onKeep={(next) => next !== '' && session.change(id, { title: next })}
              />
              <Notes value={notes} onKeep={(next) => session.change(id, { notes: next })} />
              <Line
                value={url}
                label={t('URL')}
                onKeep={(next) =>
                  session.change(id, {
                    url: next === '' || /^[a-z][\w+.-]*:/i.test(next) ? next : `https://${next}`,
                  })
                }
              />
            </Stack>
            <When session={session} reminder={reminder} />
            <SpotFields session={session} reminder={reminder} />
            <Section>
              <Toggle
                label={t('Flag')}
                isOn={flagged}
                onIsOnChange={(on) => session.change(id, { flagged: on })}
              />
              <Picker
                label={t('Priority')}
                selection={String(priority)}
                options={localizeItems(
                  PRIORITIES.map((one) => ({ value: String(one), label: PRIORITY_NAMES[one] })),
                  localize,
                )}
                onSelectionChange={(value) =>
                  session.change(id, {
                    priority: PRIORITIES.find((one) => String(one) === value) ?? 0,
                  })
                }
              />
              <Picker
                label={t('List')}
                selection={list}
                options={lists
                  .filter(({ rules }) => !rules)
                  .map((one) => ({ value: one.id, label: localize(one.name) }))}
                onSelectionChange={(to) =>
                  session.move([id], { list: to, section: null, before: null })
                }
              />
            </Section>
            <Stack gapPx={6}>
              <Text size={12} weight={600} tone="secondary">
                {t('Tags')}
              </Text>
              <Words
                words={tags}
                label={t('Add Tag…')}
                onChange={(next) =>
                  session.change(id, {
                    tags: next.map((tag) => tag.replace(/^#/, '').replaceAll(/\s+/g, '-')),
                  })
                }
              />
            </Stack>
            {parent === null && <Steps session={session} reminder={reminder} />}
            {image !== null && (
              <Pressable
                ariaLabel={t('Image')}
                onActivate={() => void session.attach(id)}
                style={{
                  layout: { width: pct(100), height: px(150), overflow: 'hidden' },
                  corners: corners(12, 'superellipse', 1.4),
                }}
              >
                <Picture source={image} />
              </Pressable>
            )}
            <Row gapPx={8}>
              {image === null ? (
                <Button size="sm" onClick={() => void session.attach(id)}>
                  {t('Add Image…')}
                </Button>
              ) : (
                <Button size="sm" onClick={() => session.change(id, { image: null })}>
                  {t('Remove Image')}
                </Button>
              )}
              <Button size="sm" destructive onClick={() => session.remove([id])}>
                {t('Delete')}
              </Button>
            </Row>
          </Form>
        </Box>
      </ScrollView>
    </Box>
  );
}
