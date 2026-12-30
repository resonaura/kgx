/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useSystemTimeLocale } from '../../../locale/system.js';
import * as React from 'react';
import { px } from '@kgx/ir';
import {
  DateField,
  Form,
  Input,
  Picker,
  Row,
  Section,
  Stack,
  Text,
  TextArea,
  Toggle,
} from '@kgx/ui';
import { Ask } from '../../ask.js';
import { placed, type Draft } from '../library/change.js';
import { alarmWords, DAY_NAMES, ruleWords } from '../library/words.js';
import { FREQUENCIES, lastOf, type Rule } from '../time/rule.js';
import { DAY, HOUR, readWall, weekdayOf, writeDay } from '../time/zone.js';
import { dateOfWall, wallOfDate, type CalendarSession } from '../session.js';
import { useCalendar } from './parts.js';
import { useTranslation, useLocalize, localizeItems, type Message } from '../../../locale/i18n.js';

const REPEATS = [
  { value: 'never', label: 'Never' },
  { value: 'daily', label: 'Every Day' },
  { value: 'weekly', label: 'Every Week' },
  { value: 'monthly', label: 'Every Month' },
  { value: 'yearly', label: 'Every Year' },
] as const;
const ALARMS = [0, 5, 10, 15, 30, 60, 120, 1440, 2880, 10_080];
const HOW_MANY: Partial<Record<Rule['every'], Message>> = {
  daily: 'Every how many days',
  weekly: 'Every how many weeks',
  monthly: 'Every how many months',
  yearly: 'Every how many years',
};
const ENDS = [
  { value: 'never', label: 'Never' },
  { value: 'count', label: 'After' },
  { value: 'until', label: 'On Date' },
] as const;
/** Cities all around; the zones of the event and of the person come before them. */
const ZONES = [
  'UTC',
  'America/Los_Angeles',
  'America/Denver',
  'America/Chicago',
  'America/New_York',
  'America/Sao_Paulo',
  'Europe/London',
  'Europe/Berlin',
  'Europe/Kyiv',
  'Asia/Dubai',
  'Asia/Kolkata',
  'Asia/Shanghai',
  'Asia/Tokyo',
  'Australia/Sydney',
];
const FLOATING = 'floating';

/** What these fields can say of a rule; any other is shown in words and stays as it is. */
const FIELDS = new Set(['every', 'interval', 'weekStart', 'count', 'until', 'days']);
const isPlain = (rule: Rule): boolean =>
  FREQUENCIES.indexOf(rule.every) <= 3 &&
  Object.keys(rule).every((key) => FIELDS.has(key)) &&
  (rule.days === undefined ||
    (rule.every === 'weekly' && rule.days.every(({ nth }) => nth === undefined)));

const number = (text: string, most: number): number =>
  Math.max(1, Math.min(most, Math.round(Number(text)) || 1));

export function RuleFields({
  rule,
  start,
  onChange,
}: {
  readonly rule: Rule | undefined;
  readonly start: number;
  readonly onChange: (rule: Rule | undefined) => void;
}) {
  const localize = useLocalize();
  const t = useTranslation();
  const system = useSystemTimeLocale();
  const plain = !rule || isPlain(rule);
  const choose = (value: string): void => {
    const every = FREQUENCIES.find((one) => one === value);
    if (value === 'own') return;
    onChange(every && { every, interval: 1, weekStart: rule?.weekStart ?? 1 });
  };
  const end = rule?.count !== undefined ? 'count' : rule?.until !== undefined ? 'until' : 'never';
  const setEnd = (value: (typeof ENDS)[number]['value']): void => {
    if (!rule) return;
    const { count: _count, until: _until, ...open } = rule;
    onChange({
      ...open,
      ...(value === 'count' ? { count: 10 } : {}),
      ...(value === 'until' ? { until: writeDay(start + 90 * DAY) } : {}),
    });
  };
  const chosen = rule?.days?.map(({ day }) => day) ?? [weekdayOf(start)];
  return (
    <Section>
      <Picker
        label={t('Repeat')}
        selection={plain ? (rule?.every ?? 'never') : 'own'}
        options={[
          ...localizeItems(REPEATS, localize),
          ...(plain ? [] : [{ value: 'own', label: t('Custom') }]),
        ]}
        onSelectionChange={choose}
      />
      {rule && !plain && (
        <Text size={12} tone="muted">
          {ruleWords(rule, system)}
        </Text>
      )}
      {rule && plain && (
        <Row align="center" justify="between">
          <Text size={13}>{t(HOW_MANY[rule.every] ?? 'Interval')}</Text>
          <Input
            aria-label={t('Interval')}
            type="number"
            value={String(rule.interval)}
            onChange={(text) => onChange({ ...rule, interval: number(text, 999) })}
            style={{ layout: { width: px(70) } }}
          />
        </Row>
      )}
      {rule && plain && rule.every === 'weekly' && (
        <Stack gapPx={6}>
          {DAY_NAMES.map((name, day) => (
            <Toggle
              key={name}
              label={localize(name)}
              isOn={chosen.includes(day)}
              onIsOnChange={(on) => {
                const days = on ? [...chosen, day] : chosen.filter((one) => one !== day);
                if (days.length === 0) return;
                onChange({
                  ...rule,
                  days: days.toSorted((a, b) => a - b).map((one) => ({ day: one })),
                });
              }}
            />
          ))}
        </Stack>
      )}
      {rule && (
        <Picker
          label={t('Ends')}
          selection={end}
          options={localizeItems(ENDS, localize)}
          onSelectionChange={setEnd}
        />
      )}
      {rule?.count !== undefined && (
        <Row align="center" justify="between">
          <Text size={13}>{t('How many times')}</Text>
          <Input
            aria-label={t('How many times')}
            type="number"
            value={String(rule.count)}
            onChange={(text) => onChange({ ...rule, count: number(text, 9999) })}
            style={{ layout: { width: px(70) } }}
          />
        </Row>
      )}
      {rule?.until !== undefined && (
        <Row align="center" justify="between">
          <Text size={13}>{t('Last day')}</Text>
          <DateField
            aria-label={t('Last day')}
            value={dateOfWall(lastOf(rule.until))}
            onChange={(date) => date && onChange({ ...rule, until: writeDay(wallOfDate(date)) })}
          />
        </Row>
      )}
    </Section>
  );
}

/** All of an event. Nothing is written before the person says so. */
export function EventEditor({
  session,
  draft: first,
  isNew,
  within,
  onDone,
  onClose,
}: {
  readonly session: CalendarSession;
  readonly draft: Draft;
  readonly isNew: boolean;
  readonly within: number;
  readonly onDone: (draft: Draft) => void;
  readonly onClose: () => void;
}) {
  const localize = useLocalize();
  const t = useTranslation();
  const system = useSystemTimeLocale();
  const { lists } = useCalendar(session);
  const [draft, setDraft] = React.useState(first);
  const change = (next: Partial<Draft>): void => setDraft((before) => ({ ...before, ...next }));
  const start = readWall(draft.start) ?? 0;
  const end = readWall(draft.end) ?? 0;
  const zones = [
    ...new Set([session.zone, ...(draft.zone === null ? [] : [draft.zone]), ...ZONES]),
  ];
  // The day in the fields is the last one, and the one that is kept comes after it.
  const last = draft.allDay ? end - DAY : end;

  const setStart = (wall: number): void => {
    const text = (at: number): string => (draft.allDay ? writeDay(at) : dateOfWall(at).toString());
    change({ start: text(wall), end: text(wall + Math.max(0, end - start)) });
  };
  const setEnd = (wall: number): void => {
    const next = Math.max(start, wall);
    change({ end: draft.allDay ? writeDay(next + DAY) : dateOfWall(next).toString() });
  };
  const setAllDay = (allDay: boolean): void => {
    const [from, to] = allDay
      ? [start - (start % DAY), end - (end % DAY) + DAY]
      : [start + 9 * HOUR, start + 10 * HOUR];
    const next = placed({ ...draft, zone: session.zone }, from, to, allDay, session.zone);
    change({ start: next.start, end: next.end, allDay, zone: next.zone });
  };
  const alarm = draft.alarms[0];
  const alarms = [...new Set([...ALARMS, ...(alarm === undefined ? [] : [alarm])])];
  const when = (label: string, wall: number, set: (wall: number) => void) => (
    <Row align="center" justify="between">
      <Text size={13}>{localize(label)}</Text>
      <DateField
        aria-label={localize(label)}
        granularity={draft.allDay ? 'day' : 'minute'}
        value={dateOfWall(wall)}
        onChange={(date) => date && set(wallOfDate(date))}
      />
    </Row>
  );
  const done = (): void => onDone({ ...draft, title: draft.title.trim() || t('New Event') });

  return (
    <Ask
      title={isNew ? t('New Event') : t('Edit Event')}
      confirm={isNew ? 'Add' : 'Save'}
      width={400}
      within={within}
      onConfirm={done}
      onClose={onClose}
    >
      <Stack gapPx={8}>
        <Input
          autoFocus
          fullWidth
          aria-label={t('Title')}
          placeholder={t('Title')}
          value={draft.title}
          onChange={(title) => change({ title })}
          onSubmit={done}
        />
        <Input
          fullWidth
          aria-label={t('Place')}
          placeholder={t('Place')}
          value={draft.place}
          onChange={(place) => change({ place })}
        />
      </Stack>
      <Form formStyle="grouped">
        <Section>
          <Toggle label={t('All day')} isOn={draft.allDay} onIsOnChange={setAllDay} />
          {when('Starts', start, setStart)}
          {when('Ends', last, setEnd)}
          {!draft.allDay && (
            <Picker
              label={t('Time zone')}
              selection={draft.zone ?? FLOATING}
              options={[
                ...zones.map((zone) => ({ value: zone, label: zone.replaceAll('_', ' ') })),
                { value: FLOATING, label: t('The same everywhere') },
              ]}
              onSelectionChange={(zone) => change({ zone: zone === FLOATING ? null : zone })}
            />
          )}
        </Section>
        <RuleFields
          rule={draft.rule}
          start={start}
          onChange={(rule) =>
            setDraft(({ rule: _rule, ...rest }) => ({ ...rest, ...(rule ? { rule } : {}) }))
          }
        />
        <Section>
          <Picker
            label={t('Calendar')}
            selection={draft.calendar}
            options={lists
              .filter(({ id }) => !session.sync.isReadOnlyList(id) || id === draft.calendar)
              .map(({ id, name }) => ({ value: id, label: name }))}
            onSelectionChange={(calendar) => change({ calendar })}
          />
          <Picker
            label={t('Alert')}
            selection={alarm === undefined ? 'none' : String(alarm)}
            options={[
              { value: 'none', label: t('None') },
              ...alarms
                .toSorted((a, b) => a - b)
                .map((before) => ({ value: String(before), label: alarmWords(before, system) })),
            ]}
            onSelectionChange={(value) =>
              change({ alarms: value === 'none' ? [] : [Number(value), ...draft.alarms.slice(1)] })
            }
          />
        </Section>
      </Form>
      <Stack gapPx={8}>
        <Input
          fullWidth
          aria-label={t('Link')}
          placeholder="https://"
          value={draft.url}
          onChange={(url) => change({ url })}
        />
        <TextArea
          ariaLabel={t('Notes')}
          placeholder={t('Notes')}
          rows={4}
          value={draft.text}
          onChange={(text) => change({ text })}
        />
      </Stack>
    </Ask>
  );
}
