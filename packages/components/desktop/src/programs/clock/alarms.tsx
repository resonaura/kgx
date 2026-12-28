/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useSystemTimeLocale } from '../../locale/system.js';
import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import {
  Box,
  Button,
  Card,
  CloseButton,
  ContentUnavailableView,
  Form,
  Input,
  KgxSwitch,
  Pressable,
  Row,
  ScrollView,
  Section,
  Stack,
  Text,
  Toggle,
  ToggleButton,
  WheelPicker,
} from '@kgx/ui';
import { Ask } from '../ask.js';
import { formatClockDigits } from './cities.js';
import { formatAlarmSchedule, type ClockSession } from './session.js';
import { SoundPickerPanel, SoundTriggerButton } from './sound-picker.js';
import { soundLabelOf } from './sounds.js';
import type { ClockAlarm, ClockSoundId } from './types.js';
import { useLocalize, useTranslation } from '../../locale/i18n.js';

const WEEKDAYS = [
  { day: 0, full: 'Sunday' },
  { day: 1, full: 'Monday' },
  { day: 2, full: 'Tuesday' },
  { day: 3, full: 'Wednesday' },
  { day: 4, full: 'Thursday' },
  { day: 5, full: 'Friday' },
  { day: 6, full: 'Saturday' },
] as const;

const HOURS_24 = Array.from({ length: 24 }, (_, i) => ({
  value: String(i),
  label: String(i).padStart(2, '0'),
}));

const HOURS_12 = Array.from({ length: 12 }, (_, i) => {
  const h = i === 0 ? 12 : i;
  return { value: String(h), label: String(h) };
});

const MINUTES_60 = Array.from({ length: 60 }, (_, i) => ({
  value: String(i),
  label: String(i).padStart(2, '0'),
}));

const PERIODS = [
  { value: 'AM', label: 'AM' },
  { value: 'PM', label: 'PM' },
] as const;

function AlarmCard({
  alarm,
  use24Hour,
  onToggle,
  onEdit,
  onDelete,
}: {
  readonly alarm: ClockAlarm;
  readonly use24Hour: boolean;
  readonly onToggle: (enabled: boolean) => void;
  readonly onEdit: () => void;
  readonly onDelete: () => void;
}): React.ReactElement {
  const localize = useLocalize();
  const t = useTranslation();
  const [hovered, setHovered] = React.useState(false);
  const { digital, period } = formatClockDigits(alarm.hour, alarm.minute, use24Hour);
  const schedule = formatAlarmSchedule(alarm.repeatDays).split(', ').map(localize).join(', ');
  const dimmed = !alarm.enabled;

  return (
    <Card
      variant="plain"
      radiusPx={18}
      paddingPx={18}
      dataKind="clock-alarm-card"
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      style={{
        layout: {
          position: 'relative',
          display: 'flex',
          direction: 'column',
          justifyContent: 'between',
          gap: px(12),
          minWidth: px(0),
        },
        opacity: dimmed ? 0.62 : 1,
      }}
    >
      {hovered && (
        <Box style={{ layout: { position: 'absolute', inset: { top: px(8), left: px(8) } } }}>
          <CloseButton
            size="sm"
            aria-label={t('Delete {name}', { name: alarm.label || t('Alarm') })}
            onPress={onDelete}
          />
        </Box>
      )}

      <Row align="center" justify="between" gapPx={12} style={{ layout: { width: pct(100) } }}>
        <Pressable
          ariaLabel={t('Edit {name} alarm', { name: alarm.label || digital })}
          onActivate={onEdit}
          style={{
            layout: {
              display: 'flex',
              direction: 'row',
              alignItems: 'end',
              gap: px(4),
              flexGrow: 1,
              minWidth: px(0),
            },
            cursor: 'pointer',
          }}
        >
          <Text
            size={36}
            weight={400}
            style={{ typography: { tabularNums: true, lineHeight: 1.05 } }}
          >
            {digital}
          </Text>
          {period !== '' && (
            <Text
              size={16}
              weight={400}
              tone="secondary"
              style={{ layout: { padding: insets(0, 0, 3, 0) } }}
            >
              {period}
            </Text>
          )}
        </Pressable>

        <KgxSwitch
          aria-label={t('Toggle {name} alarm', { name: alarm.label || digital })}
          checked={alarm.enabled}
          onCheckedChange={onToggle}
        />
      </Row>

      <Pressable
        ariaLabel={t('Edit {name} schedule', { name: alarm.label || digital })}
        onActivate={onEdit}
        style={{
          layout: { display: 'flex', direction: 'column', gap: px(3), width: pct(100) },
          cursor: 'pointer',
        }}
      >
        <Row align="center" gapPx={6}>
          <Text size={14} weight={600} style={{ typography: { truncate: true } }}>
            {alarm.label.trim() || t('Alarm')}
          </Text>
          {alarm.snoozedUntil !== undefined && (
            <Box
              style={{
                layout: { padding: insets(1, 6) },
                corners: corners(99, 'round'),
                material: new SolidMaterial(colorToken('accent', 0.16)),
              }}
            >
              <Text size={10.5} weight={600} tone="accent">
                {t('Snoozed')}
              </Text>
            </Box>
          )}
        </Row>
        <Text size={12.5} tone="secondary" style={{ typography: { truncate: true } }}>
          {`${schedule} · ${localize(soundLabelOf(alarm.sound))}`}
        </Text>
      </Pressable>
    </Card>
  );
}

/** Create / Edit Alarm modal reusing KGX 3D cylindrical Wheel Pickers, Form, Input, ToggleButton, Picker, and Toggle. */
export function AlarmEditorModal({
  session,
  alarmId,
  windowHeight,
}: {
  readonly session: ClockSession;
  readonly alarmId: string | null;
  readonly windowHeight: number;
}): React.ReactElement {
  const localize = useLocalize();
  const t = useTranslation();
  const system = useSystemTimeLocale();
  const state = React.useSyncExternalStore(
    session.state.subscribe,
    session.state.state,
    session.state.state,
  );
  const existing = alarmId ? state.alarms.find((a) => a.id === alarmId) : undefined;

  const [hour24, setHour24] = React.useState(existing?.hour ?? 7);
  const [minute, setMinute] = React.useState(existing?.minute ?? 0);
  const [label, setLabel] = React.useState(existing?.label ?? t('Alarm'));
  const [repeatDays, setRepeatDays] = React.useState<readonly number[]>(existing?.repeatDays ?? []);
  const [sound, setSound] = React.useState<Exclude<ClockSoundId, 'stop-playing'>>(
    existing?.sound ?? 'sunrise',
  );
  const [snooze, setSnooze] = React.useState(existing?.snooze ?? true);
  const [pickingSound, setPickingSound] = React.useState(false);

  React.useEffect(() => () => session.sounds.stop(), [session]);

  const isPm = hour24 >= 12;
  const displayHour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;

  const selectHourWheel = (val: string): void => {
    const parsed = Number.parseInt(val, 10);
    if (!Number.isFinite(parsed)) return;
    if (system.is24HourTime) {
      setHour24(Math.max(0, Math.min(23, parsed)));
      return;
    }
    const base = parsed === 12 ? 0 : parsed;
    setHour24(isPm ? base + 12 : base);
  };

  const selectPeriodWheel = (period: 'AM' | 'PM'): void => {
    const base = hour24 % 12;
    setHour24(period === 'PM' ? base + 12 : base);
  };

  const toggleDay = (day: number): void => {
    setRepeatDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort((a, b) => a - b),
    );
  };

  const save = (): void => {
    session.sounds.stop();
    session.saveAlarm(
      {
        hour: hour24,
        minute,
        label: label.trim() || t('Alarm'),
        repeatDays,
        sound,
        snooze,
      },
      existing?.id ?? null,
    );
  };

  if (pickingSound) {
    const finishSoundPick = (): void => {
      session.sounds.stop();
      setPickingSound(false);
    };
    return (
      <Ask
        title={t('Alarm Sound')}
        confirm={t('Done')}
        width={440}
        within={windowHeight}
        onConfirm={finishSoundPick}
        onClose={finishSoundPick}
      >
        <SoundPickerPanel
          value={sound}
          sounds={session.sounds}
          maxListHeight={Math.max(165, windowHeight - 335)}
          onSelect={(next) => {
            if (next !== 'stop-playing') setSound(next);
          }}
        />
      </Ask>
    );
  }

  return (
    <Ask
      title={existing ? t('Edit Alarm') : t('Add Alarm')}
      confirm={t('Save')}
      width={440}
      within={windowHeight}
      onConfirm={save}
      onClose={() => {
        session.sounds.stop();
        session.setModal(null);
      }}
    >
      <Stack gapPx={14}>
        {/* Unified multi-column 3D Cylindrical Wheel Time Picker */}
        <Box style={{ layout: { width: pct(100), maxWidth: px(320), alignSelf: 'center' } }}>
          <WheelPicker
            ariaLabel={t('Alarm time')}
            columns={[
              {
                id: 'alarm-hour',
                label: t('Hour'),
                options: system.is24HourTime ? HOURS_24 : HOURS_12,
                value: String(system.is24HourTime ? hour24 : displayHour12),
                loop: true,
                separatorAfter: ':',
                onChange: selectHourWheel,
              },
              {
                id: 'alarm-minute',
                label: t('Minute'),
                options: MINUTES_60,
                value: String(minute),
                loop: true,
                onChange: (val) => {
                  const m = Number.parseInt(val, 10);
                  if (Number.isFinite(m)) setMinute(m);
                },
              },
              ...(!system.is24HourTime
                ? [
                    {
                      id: 'alarm-period',
                      label: t('Period'),
                      options: PERIODS,
                      value: isPm ? 'PM' : 'AM',
                      widthPx: 86,
                      onChange: (val: string) => selectPeriodWheel(val as 'AM' | 'PM'),
                    },
                  ]
                : []),
            ]}
          />
        </Box>

        <Input
          fullWidth
          aria-label={t('Alarm label')}
          placeholder={t('Alarm')}
          value={label}
          onChange={setLabel}
          onSubmit={save}
        />

        {/* Repeat day pills */}
        <Stack gapPx={6}>
          <Row justify="between" align="center">
            <Text size={12} weight={600} tone="secondary">
              {t('Repeat')}
            </Text>
            <Text size={12} tone="secondary">
              {formatAlarmSchedule(repeatDays).split(', ').map(localize).join(', ')}
            </Text>
          </Row>
          <Row gapPx={6} justify="between" style={{ layout: { width: pct(100) } }}>
            {WEEKDAYS.map(({ day, full }) => {
              const selected = repeatDays.includes(day);
              return (
                <ToggleButton
                  key={day}
                  size="sm"
                  aria-label={localize(full)}
                  isSelected={selected}
                  variant={selected ? 'primary' : 'secondary'}
                  onChange={() => toggleDay(day)}
                  style={{
                    layout: { width: px(36), height: px(36), padding: insets(0) },
                    corners: corners(18, 'round'),
                  }}
                >
                  {localize(`initial ${full}`)}
                </ToggleButton>
              );
            })}
          </Row>
        </Stack>

        <Form formStyle="grouped">
          <Section>
            <SoundTriggerButton
              label={t('Sound')}
              value={sound}
              sounds={session.sounds}
              onOpen={() => setPickingSound(true)}
            />
            <Toggle label={t('Snooze (9 min)')} isOn={snooze} onIsOnChange={setSnooze} />
          </Section>
        </Form>
      </Stack>
    </Ask>
  );
}

/** Alarms tab: responsive grid of macOS alarm cards with live switches & edit dialog. */
export function AlarmsTab({
  session,
  windowWidth,
}: {
  readonly session: ClockSession;
  readonly windowWidth: number;
}): React.ReactElement {
  const t = useTranslation();
  const system = useSystemTimeLocale();
  const state = React.useSyncExternalStore(
    session.state.subscribe,
    session.state.state,
    session.state.state,
  );
  const sorted = React.useMemo(
    () =>
      [...state.alarms].sort((a, b) => (a.hour !== b.hour ? a.hour - b.hour : a.minute - b.minute)),
    [state.alarms],
  );
  const columns = windowWidth < 640 ? 1 : windowWidth < 920 ? 2 : 3;

  return (
    <ScrollView orientation="vertical" style={{ layout: { flexGrow: 1, width: pct(100) } }}>
      <Stack gapPx={16} style={{ layout: { padding: insets(12, 20, 24, 20), width: pct(100) } }}>
        {sorted.length === 0 ? (
          <ContentUnavailableView
            title={t('No Alarms')}
            systemImage="bell"
            description={t(
              'Create an alarm to receive repeating alerts even when Clock is closed.',
            )}
            actions={
              <Button
                variant="primary"
                onClick={() => session.setModal({ kind: 'edit-alarm', alarmId: null })}
              >
                {t('Add Alarm')}
              </Button>
            }
          />
        ) : (
          <Box
            dataKind="clock-alarms-grid"
            style={{
              layout: {
                display: 'grid',
                gridColumns: columns,
                gap: px(14),
                width: pct(100),
              },
            }}
          >
            {sorted.map((alarm) => (
              <AlarmCard
                key={alarm.id}
                alarm={alarm}
                use24Hour={system.is24HourTime}
                onToggle={(enabled) => session.toggleAlarm(alarm.id, enabled)}
                onEdit={() => session.setModal({ kind: 'edit-alarm', alarmId: alarm.id })}
                onDelete={() => session.deleteAlarm(alarm.id)}
              />
            ))}
          </Box>
        )}
      </Stack>
    </ScrollView>
  );
}
