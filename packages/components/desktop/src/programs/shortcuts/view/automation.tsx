/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { Button, Input, Row, SegmentedControl, Select, Stack, Text, Toggle } from '@kgx/ui';
import { useLocalize, useTranslation, type Message } from '../../../locale/i18n.js';
import { systemLocale, useSystemTimeLocale } from '../../../locale/system.js';
import { Ask } from '../../ask.js';
import {
  DAYS,
  TRIGGERS,
  type Automation,
  type Day,
  type Trigger,
  type TriggerKind,
} from '../library/types.js';
import type { ShortcutsSession } from '../session.js';
import { KINDS } from './automations.js';

const freshOf = (kind: TriggerKind, app: string): Trigger => {
  switch (kind) {
    case 'app':
      return { kind, app, when: 'open' };
    case 'focus':
      return { kind, when: 'on' };
    case 'wifi':
      return { kind, network: '', when: 'join' };
    case 'battery':
      return { kind, when: 'below', level: 20 };
    case 'device':
      return { kind, device: '', when: 'join' };
    default:
      return { kind: 'time', at: '09:00', days: DAYS };
  }
};

function Days({
  days,
  onChange,
}: {
  readonly days: readonly Day[];
  readonly onChange: (days: readonly Day[]) => void;
}): React.ReactElement {
  const system = useSystemTimeLocale();
  const short = new Intl.DateTimeFormat(systemLocale(system), {
    weekday: 'short',
    timeZone: 'UTC',
  });
  const long = new Intl.DateTimeFormat(systemLocale(system), { weekday: 'long', timeZone: 'UTC' });
  return (
    <Row gapPx={4} wrap>
      {DAYS.map((day, at) => {
        const on = days.includes(day);
        const date = Date.UTC(2026, 0, 5 + at);
        return (
          <Button
            key={day}
            size="sm"
            variant={on ? 'primary' : 'secondary'}
            aria-label={long.format(date)}
            aria-pressed={on}
            onClick={() => onChange(DAYS.filter((one) => (one === day ? !on : days.includes(one))))}
          >
            {short.format(date)}
          </Button>
        );
      })}
    </Row>
  );
}

/** When an automation begins, and what of it can be chosen. */
function TriggerFields({
  session,
  trigger,
  onChange,
}: {
  readonly session: ShortcutsSession;
  readonly trigger: Trigger;
  readonly onChange: (trigger: Trigger) => void;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const pick = <One extends string>(
    label: Message,
    value: One,
    items: readonly (readonly [One, string])[],
    change: (value: One) => void,
  ): React.ReactElement => (
    <Select<One>
      aria-label={t(label)}
      value={value}
      items={items.map(([id, name]) => ({ value: id, label: name }))}
      onChange={change}
    />
  );
  switch (trigger.kind) {
    case 'time':
      return (
        <Stack gapPx={8}>
          <Input
            type="time"
            aria-label={t('Time')}
            value={trigger.at}
            onChange={(at) => /^\d\d:\d\d$/.test(at) && onChange({ ...trigger, at })}
          />
          <Days days={trigger.days} onChange={(days) => onChange({ ...trigger, days })} />
        </Stack>
      );
    case 'app':
      return (
        <Stack gapPx={8}>
          {pick(
            'App',
            trigger.app,
            session.host.apps().map(({ id, name }) => [id, localize(name)] as const),
            (app) => onChange({ ...trigger, app }),
          )}
          {pick(
            'When',
            trigger.when,
            [
              ['open', t('Opens')],
              ['close', t('Closes')],
            ] as const,
            (when) => onChange({ ...trigger, when }),
          )}
        </Stack>
      );
    case 'focus':
      return pick(
        'When',
        trigger.when,
        [
          ['on', t('Turns on')],
          ['off', t('Turns off')],
        ] as const,
        (when) => onChange({ ...trigger, when }),
      );
    case 'wifi':
      return (
        <Stack gapPx={8}>
          {pick(
            'Wi-Fi',
            trigger.network,
            [
              ['', t('any network')],
              ...session.host.networks().map(({ name }) => [name, name] as const),
            ],
            (network) => onChange({ ...trigger, network }),
          )}
          {pick(
            'When',
            trigger.when,
            [
              ['join', t('Is joined')],
              ['leave', t('Is left')],
            ] as const,
            (when) => onChange({ ...trigger, when }),
          )}
        </Stack>
      );
    case 'battery':
      return (
        <Stack gapPx={8}>
          {pick(
            'When',
            trigger.when,
            [
              ['below', t('Falls below')],
              ['above', t('Rises above')],
              ['charge', t('The charger is connected')],
            ] as const,
            (when) => onChange({ ...trigger, when }),
          )}
          {trigger.when !== 'charge' && (
            <Input
              type="number"
              min={1}
              max={100}
              aria-label={t('Battery Level')}
              value={String(trigger.level)}
              onChange={(text) => {
                const level = Math.round(Number(text));
                if (level >= 1 && level <= 100) onChange({ ...trigger, level });
              }}
            />
          )}
        </Stack>
      );
    case 'device':
      return (
        <Stack gapPx={8}>
          {pick(
            'Bluetooth',
            trigger.device,
            [
              ['', t('any device')],
              ...session.host.devices().map(({ name }) => [name, name] as const),
            ],
            (device) => onChange({ ...trigger, device }),
          )}
          {pick(
            'When',
            trigger.when,
            [
              ['join', t('Connects')],
              ['leave', t('Disconnects')],
            ] as const,
            (when) => onChange({ ...trigger, when }),
          )}
        </Stack>
      );
    default:
      return <></>;
  }
}

export function AutomationDialog({
  session,
  id,
  within,
  onClose,
}: {
  readonly session: ShortcutsSession;
  readonly id: string | null;
  readonly within: number;
  readonly onClose: () => void;
}): React.ReactElement {
  const t = useTranslation();
  const { automations, shortcuts } = session.library;
  const [draft, setDraft] = React.useState<Omit<Automation, 'id'>>(
    () =>
      automations.find((one) => one.id === id) ?? {
        on: true,
        ask: true,
        shortcut: shortcuts[0]?.id ?? '',
        trigger: freshOf('time', ''),
      },
  );
  const { trigger, ask, shortcut } = draft;
  const label = (text: Message): React.ReactElement => (
    <Text size={12} weight={600} tone="muted">
      {t(text)}
    </Text>
  );
  return (
    <Ask
      title={t(id === null ? 'New Automation' : 'Edit Automation')}
      confirm={id === null ? 'Add' : 'Save'}
      disabled={shortcut === '' || (trigger.kind === 'time' && trigger.days.length === 0)}
      within={within}
      width={440}
      onClose={onClose}
      onConfirm={() => {
        session.keepAutomation(draft, id);
        session.set({ place: 'automations', open: null });
        onClose();
      }}
    >
      <Stack gapPx={10}>
        {label('When')}
        <SegmentedControl<TriggerKind>
          aria-label={t('When')}
          size="sm"
          value={trigger.kind}
          items={TRIGGERS.map((kind) => ({ value: kind, label: t(KINDS[kind][0]) }))}
          onChange={(kind) =>
            setDraft({ ...draft, trigger: freshOf(kind, session.host.apps()[0]?.id ?? '') })
          }
        />
        <TriggerFields
          session={session}
          trigger={trigger}
          onChange={(next) => setDraft({ ...draft, trigger: next })}
        />
        {label('Shortcut')}
        <Select<string>
          aria-label={t('Shortcut')}
          value={shortcut}
          items={shortcuts.map((one) => ({ value: one.id, label: one.name }))}
          onChange={(next) => setDraft({ ...draft, shortcut: next })}
        />
        <Row align="center" justify="between">
          <Text size={13}>{t('Ask Before Running')}</Text>
          <Toggle
            aria-label={t('Ask Before Running')}
            isOn={ask}
            onChange={(next) => setDraft({ ...draft, ask: next })}
          />
        </Row>
      </Stack>
    </Ask>
  );
}
