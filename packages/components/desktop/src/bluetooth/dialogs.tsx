/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { px } from '@kgx/ir';
import {
  DeviceIcon,
  type BluetoothDevice,
  type Charge,
  type DeviceSetting,
  type PairQuestion,
} from '@kgx/shell';
import {
  Box,
  Button,
  Form,
  Input,
  LabeledContent,
  Modal,
  Picker,
  Row,
  Section,
  Slider,
  Stack,
  Text,
  Toggle,
} from '@kgx/ui';
import { useTranslation, type Message } from '../locale/i18n.js';
import { Ask } from '../programs/ask.js';
import {
  codeFits,
  DEVICE_SETTINGS,
  nameFits,
  type BluetoothMore,
  type DeviceSettingId,
} from './port.js';

const LABELS: Readonly<Record<DeviceSettingId, Message>> = {
  listening: 'btListening',
  ambientLevel: 'btAmbientLevel',
  adaptiveLevel: 'btAdaptiveLevel',
  voiceFocus: 'btVoiceFocus',
  conversation: 'btConversation',
  personalVolume: 'btPersonalVolume',
  oneBud: 'btOneBud',
  allowOff: 'btAllowOff',
  earDetection: 'btEarDetection',
  pressLeft: 'btPressLeft',
  pressRight: 'btPressRight',
  pressSpeed: 'btPressSpeed',
  holdTime: 'btHoldTime',
  volumeSwipe: 'btVolumeSwipe',
  swipeTime: 'btSwipeTime',
  crownReversed: 'btCrownReversed',
  microphone: 'btMicrophone',
  chimeVolume: 'btChimeVolume',
  caseSounds: 'btCaseSounds',
  caseVolume: 'btCaseVolume',
  sleepDetection: 'btSleepDetection',
  autoConnect: 'btAutoConnect',
};
const HINTS: Partial<Readonly<Record<DeviceSettingId, Message>>> = {
  adaptiveLevel: 'btAdaptiveLevelHint',
  conversation: 'btConversationHint',
  personalVolume: 'btPersonalVolumeHint',
  oneBud: 'btOneBudHint',
  earDetection: 'btEarDetectionHint',
  sleepDetection: 'btSleepDetectionHint',
};
const OPTIONS: Readonly<Record<string, Message>> = {
  off: 'off',
  cancel: 'btCancelling',
  ambient: 'btAmbient',
  adaptive: 'btAdaptive',
  wind: 'btWind',
  listening: 'btListening',
  assistant: 'btAssistant',
  auto: 'auto',
  left: 'btLeft',
  right: 'btRight',
  normal: 'btNormal',
  slow: 'btSlow',
  slowest: 'btSlowest',
};
/** A setting that means nothing until another one has this value. */
const NEEDS: Partial<Readonly<Record<DeviceSettingId, string>>> = {
  ambientLevel: 'ambient',
  adaptiveLevel: 'adaptive',
  voiceFocus: 'ambient',
};

function Setting({
  id,
  setting,
  change,
}: {
  readonly id: DeviceSettingId;
  readonly setting: DeviceSetting;
  readonly change: (value: DeviceSetting['value']) => void;
}) {
  const t = useTranslation();
  const label = t(LABELS[id]);
  const hint = HINTS[id];
  const description = hint && t(hint);
  if (setting.kind === 'switch')
    return (
      <Toggle label={label} description={description} isOn={setting.value} onIsOnChange={change} />
    );
  if (setting.kind === 'level')
    return (
      <LabeledContent label={label} description={description}>
        <Box style={{ layout: { width: px(170) } }}>
          <Slider
            aria-label={label}
            min={setting.min}
            max={setting.max}
            value={setting.value}
            onChange={(value) => change(Math.round(value))}
          />
        </Box>
      </LabeledContent>
    );
  return (
    <Picker<string>
      label={label}
      description={description}
      selection={setting.value}
      options={setting.options.map((value) => {
        const named = OPTIONS[value];
        return { value, label: named ? t(named) : value };
      })}
      onSelectionChange={change}
    />
  );
}

/** The settings of a device in the order that the system has for them. */
export function DeviceSettings({
  settings,
  change,
}: {
  readonly settings: readonly DeviceSetting[];
  readonly change: (id: string, value: DeviceSetting['value']) => void;
}) {
  const listening = settings.find(({ id }) => id === 'listening')?.value;
  const rows = DEVICE_SETTINGS.flatMap((id) => {
    const setting = settings.find((one) => one.id === id);
    const needs = NEEDS[id];
    if (!setting || (needs !== undefined && needs !== listening)) return [];
    return <Setting key={id} id={id} setting={setting} change={(value) => change(id, value)} />;
  });
  return rows.length > 0 ? <Section>{rows}</Section> : null;
}

/** One device: what it is, how full it is, and all that it lets be set. */
export function DeviceDialog({
  device,
  more,
  onConnect,
  onForget,
  onClose,
}: {
  readonly device: BluetoothDevice;
  readonly more: BluetoothMore;
  readonly onConnect: (on: boolean) => void;
  readonly onForget: () => void;
  readonly onClose: () => void;
}) {
  const t = useTranslation();
  const [name, call] = React.useState(device.name);
  const [failed, fail] = React.useState(false);
  const { id, charge, settings, connected = false, busy = false } = device;
  const rename = (): void => {
    const next = name.trim();
    if (next === device.name) return;
    if (!nameFits(next)) {
      call(device.name);
      return;
    }
    fail(false);
    more.rename(id, next).catch(() => fail(true));
  };
  const parts: readonly (readonly [Message, Charge | undefined])[] = [
    ['battery', charge?.whole],
    ['btLeft', charge?.left],
    ['btRight', charge?.right],
    ['btCase', charge?.case],
  ];
  const facts: readonly (readonly [Message, string | undefined])[] = [
    ['btMaker', device.maker],
    ['btModel', device.model],
    ['btVersion', device.version],
    ['btAddress', device.address],
  ];
  const full = parts.flatMap(([label, part]) =>
    part ? (
      <LabeledContent
        key={label}
        label={t(label)}
        value={t(part.charging ? 'btCharging' : 'btLevel', { level: Math.round(part.level) })}
      />
    ) : (
      []
    ),
  );
  const known = facts.flatMap(([label, value]) =>
    value === undefined ? [] : <LabeledContent key={label} label={t(label)} value={value} />,
  );
  return (
    <Modal
      open
      title={device.name}
      onOpenChange={onClose}
      footer={
        <Row gapPx={8} justify="end">
          <Button destructive onClick={onForget}>
            {t('btForget')}
          </Button>
          <Button disabled={busy} onClick={() => onConnect(!connected)}>
            {t(busy ? 'btConnecting' : connected ? 'wifiLeave' : 'btConnect')}
          </Button>
          <Button variant="primary" onClick={onClose}>
            {t('done')}
          </Button>
        </Row>
      }
    >
      <Form formStyle="grouped">
        <Section>
          <Row justify="center" paddingPx={6}>
            <DeviceIcon kind={device.kind} size={54} />
          </Row>
          <LabeledContent label={t('btName')}>
            <Box style={{ layout: { width: px(200) } }}>
              <Input
                value={name}
                aria-label={t('btName')}
                onChange={call}
                onBlur={rename}
                onSubmit={rename}
              />
            </Box>
          </LabeledContent>
          {full}
        </Section>
        {failed && (
          <Text size={12} tone="critical" role="alert">
            {t('wifiFailed')}
          </Text>
        )}
        {connected && settings && (
          <DeviceSettings
            settings={settings}
            change={(setting, value) => more.change(id, setting, value)}
          />
        )}
        {known.length > 0 && <Section>{known}</Section>}
      </Form>
    </Modal>
  );
}

const QUESTIONS: Readonly<Record<PairQuestion['kind'], Message>> = {
  allow: 'btAllowHint',
  compare: 'btCompareHint',
  show: 'btShowHint',
  enter: 'btEnterHint',
};

/** What a device asks before it is paired. */
export function PairDialog({
  question: { device, kind, code },
  answer,
}: {
  readonly question: PairQuestion;
  readonly answer: BluetoothMore['answer'];
}) {
  const t = useTranslation();
  const [typed, type] = React.useState('');
  const enter = kind === 'enter';
  const confirm = (): void => {
    if (enter) {
      if (codeFits(typed)) answer(true, typed);
    } else answer(true);
  };
  return (
    <Ask
      title={t('btPairWith', { name: device })}
      description={t(QUESTIONS[kind])}
      confirm={t(kind === 'show' ? 'done' : 'btPair')}
      cancel={t('cancel')}
      disabled={enter && !codeFits(typed)}
      onConfirm={confirm}
      onClose={() => answer(false)}
    >
      <Stack gapPx={8} align="center">
        {code !== undefined && (
          <Text size={26} weight={600}>
            {code}
          </Text>
        )}
        {enter && (
          <Input
            autoFocus
            value={typed}
            aria-label={t('btCode')}
            placeholder={t('btCode')}
            onChange={type}
            onSubmit={confirm}
          />
        )}
      </Stack>
    </Ask>
  );
}
