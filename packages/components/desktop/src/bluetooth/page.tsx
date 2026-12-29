/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { px } from '@kgx/ir';
import { chargeText, DeviceIcon, type BluetoothDevice } from '@kgx/shell';
import { Box, Button, KgxIcon, Row, Section, Spinner, Stack, Text } from '@kgx/ui';
import type { BluetoothPort } from '../core/ports.js';
import { useTranslation } from '../locale/i18n.js';
import { Ask } from '../programs/ask.js';
import { PageSwitch } from '../settings/header.js';
import { usePort } from '../view/context.js';
import { DeviceDialog, PairDialog } from './dialogs.js';

function DeviceRow({
  device,
  detail,
  children,
}: {
  readonly device: BluetoothDevice;
  readonly detail?: string;
  readonly children: React.ReactNode;
}) {
  return (
    <Row
      dataKind="bluetooth-device"
      gapPx={12}
      align="center"
      style={{ layout: { minHeight: px(40) } }}
    >
      <Box ariaHidden style={{ layout: { width: px(28), flexShrink: 0 } }}>
        <DeviceIcon kind={device.kind} size={26} />
      </Box>
      <Stack gapPx={1} style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
        <Text size={13} style={{ typography: { truncate: true } }}>
          {device.name}
        </Text>
        {detail !== undefined && (
          <Text size={12} tone="secondary" style={{ typography: { truncate: true } }}>
            {detail}
          </Text>
        )}
      </Stack>
      {children}
    </Row>
  );
}

export function BluetoothPage({
  port,
  alone = false,
}: {
  readonly port: BluetoothPort;
  /** No shell is around to show what a device asks. */
  readonly alone?: boolean;
}) {
  const t = useTranslation();
  const { available, enabled, devices, nearby = [], searching, visible, asking } = usePort(port);
  const { more } = port;
  const [open, show] = React.useState<string>();
  const [forgetting, forget] = React.useState<BluetoothDevice>();
  const [failure, fail] = React.useState('');
  const [pairing, begin] = React.useState<string>();
  React.useEffect(() => (more && enabled ? more.search() : undefined), [more, enabled]);
  const shown = devices.find(({ id }) => id === open);
  const pair = ({ id, name }: BluetoothDevice): void => {
    if (!more) return;
    fail('');
    begin(id);
    more
      .pair(id)
      .catch(() => fail(t('btPairFailed', { name })))
      .finally(() => begin((now) => (now === id ? undefined : now)));
  };
  const stateOf = (device: BluetoothDevice): string => {
    if (device.busy) return t('btConnecting');
    const charge = device.connected ? chargeText(device.charge, t) : undefined;
    return [t(device.connected ? 'connected' : 'cableNone'), charge ?? device.detail]
      .filter(Boolean)
      .join(' · ');
  };
  return (
    <>
      <Section
        footer={enabled && visible !== undefined ? t('btVisible', { name: visible }) : undefined}
      >
        <PageSwitch
          page="Bluetooth"
          label={t('bluetooth')}
          hint={t(available ? 'btHint' : 'unavailable')}
          isOn={enabled}
          disabled={!available}
          onChange={port.enable}
        />
      </Section>
      {failure !== '' && (
        <Text size={12} tone="critical" role="alert">
          {failure}
        </Text>
      )}
      {enabled && (
        <Section header={t('btMine')}>
          {devices.length === 0 && <Text tone="secondary">{t('btNone')}</Text>}
          {devices.map((device) => (
            <DeviceRow key={device.id} device={device} detail={stateOf(device)}>
              {!device.connected && (
                <Button
                  size="sm"
                  disabled={device.busy}
                  onClick={() => port.connect(device.id, true)}
                >
                  {t('btConnect')}
                </Button>
              )}
              {more ? (
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={t('moreAbout', { name: device.name })}
                  icon={<KgxIcon name="info" size={16} />}
                  onClick={() => show(device.id)}
                />
              ) : (
                device.connected && (
                  <Button size="sm" onClick={() => port.connect(device.id, false)}>
                    {t('wifiLeave')}
                  </Button>
                )
              )}
            </DeviceRow>
          ))}
        </Section>
      )}
      {enabled && more && (
        <Section header={t('btNearby')}>
          {nearby.map((device) => (
            <DeviceRow key={device.id} device={device}>
              <Button size="sm" disabled={pairing !== undefined} onClick={() => pair(device)}>
                {t(pairing === device.id ? 'btConnecting' : 'btConnect')}
              </Button>
            </DeviceRow>
          ))}
          {searching && (
            <Row gapPx={8} align="center" role="status">
              <Spinner size="sm" />
              <Text size={12} tone="secondary">
                {t('btSearching')}
              </Text>
            </Row>
          )}
        </Section>
      )}
      {more && shown && !forgetting && (
        <DeviceDialog
          key={shown.id}
          device={shown}
          more={more}
          onConnect={(on) => port.connect(shown.id, on)}
          onForget={() => forget(shown)}
          onClose={() => show(undefined)}
        />
      )}
      {more && forgetting && (
        <Ask
          title={t('btForgetOf', { name: forgetting.name })}
          description={t('btForgetHint')}
          confirm={t('btForget')}
          cancel={t('cancel')}
          destructive
          onClose={() => forget(undefined)}
          onConfirm={() => {
            more.forget(forgetting.id).catch(() => fail(t('wifiFailed')));
            forget(undefined);
            show(undefined);
          }}
        />
      )}
      {alone && more && asking && <PairDialog question={asking} answer={more.answer} />}
    </>
  );
}
