/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { Box, Button, Input, Modal, Picker, Row, Section, Stack, Text, Toggle } from '@kgx/ui';
import { useTranslation } from '../../locale/i18n.js';
import { AppleAuthDiagnosticsPanel } from './apple-diagnostics.js';
import type { LocatorSession, LocatorState } from './session.js';
import type { DeviceForm, ItemForm, LocatorProviderKind } from './types.js';

export type LocatorModalKind = 'none' | 'add' | 'providers' | 'notifications';

const NETWORKS = {
  'yuzu-findd': ['locProviderYuzu', 'locNetOwn'],
  'apple-bridge': ['locProviderApple', 'locNetApple'],
  'google-bridge': ['locProviderGoogle', 'locNetGoogle'],
} as const satisfies Readonly<Record<LocatorProviderKind, readonly [string, string]>>;

export function LocatorModals({
  active,
  onClose,
  session,
  state,
}: {
  readonly active: LocatorModalKind;
  readonly onClose: () => void;
  readonly session: LocatorSession;
  readonly state: LocatorState;
}): React.ReactElement | null {
  const t = useTranslation();
  const [addMode, setAddMode] = React.useState<'beacon' | 'linux' | 'friend'>('beacon');
  const [name, setName] = React.useState('');
  const [secondary, setSecondary] = React.useState('');
  const [itemForm, setItemForm] = React.useState<ItemForm>('keys');
  const [deviceForm, setDeviceForm] = React.useState<DeviceForm>('desktop');

  if (active === 'none') return null;

  if (active === 'add') {
    return (
      <Modal
        open
        title={t('locAddTitle')}
        onOpenChange={(next) => {
          if (!next) onClose();
        }}
        footer={
          <Row gapPx={8} justify="end">
            <Button onClick={onClose}>{t('locClose')}</Button>
            <Button
              variant="filled"
              disabled={name.trim() === ''}
              onClick={() => {
                if (addMode === 'beacon') session.addBeaconItem(name, itemForm, secondary);
                else if (addMode === 'linux') session.registerHausDevice(name, deviceForm);
                else session.shareWithFriend(name, secondary);
                setName('');
                setSecondary('');
                onClose();
              }}
            >
              {t('locSave')}
            </Button>
          </Row>
        }
      >
        <Stack gapPx={12} style={{ layout: { width: pct(100) } }}>
          <Row gapPx={6} wrap>
            <Button
              size="sm"
              variant={addMode === 'beacon' ? 'filled' : 'glass'}
              onClick={() => setAddMode('beacon')}
            >
              {t('locAddBeacon')}
            </Button>
            <Button
              size="sm"
              variant={addMode === 'linux' ? 'filled' : 'glass'}
              onClick={() => setAddMode('linux')}
            >
              {t('locAddLinux')}
            </Button>
            <Button
              size="sm"
              variant={addMode === 'friend' ? 'filled' : 'glass'}
              onClick={() => setAddMode('friend')}
            >
              {t('locAddFriend')}
            </Button>
          </Row>

          {addMode === 'beacon' && (
            <Stack gapPx={8}>
              <Input
                aria-label={t('locItemName')}
                placeholder={t('locItemName')}
                value={name}
                onChange={setName}
              />
              <Picker
                label={t('locItems')}
                selection={itemForm}
                options={[
                  { value: 'keys', label: t('locFormKeys') },
                  { value: 'backpack', label: t('locFormBackpack') },
                  { value: 'luggage', label: t('locFormLuggage') },
                  { value: 'wallet', label: t('locFormWallet') },
                  { value: 'tag', label: t('locFormTag') },
                ]}
                onSelectionChange={(v) => setItemForm(v as ItemForm)}
              />
              <Input
                aria-label={t('locBeaconKey')}
                placeholder={t('locBeaconKey')}
                value={secondary}
                onChange={setSecondary}
              />
            </Stack>
          )}

          {addMode === 'linux' && (
            <Stack gapPx={8}>
              <Input
                aria-label={t('locDeviceName')}
                placeholder={t('locDeviceName')}
                value={name}
                onChange={setName}
              />
              <Picker
                label={t('locDevices')}
                selection={deviceForm}
                options={[
                  { value: 'desktop', label: t('locFormDesktop') },
                  { value: 'laptop', label: t('locFormLaptop') },
                  { value: 'tablet', label: t('locFormTablet') },
                  { value: 'phone', label: t('locFormPhone') },
                ]}
                onSelectionChange={(v) => setDeviceForm(v as DeviceForm)}
              />
            </Stack>
          )}

          {addMode === 'friend' && (
            <Stack gapPx={8}>
              <Input
                aria-label={t('locFriendName')}
                placeholder={t('locFriendName')}
                value={name}
                onChange={setName}
              />
              <Input
                aria-label={t('locFriendHandle')}
                placeholder={t('locFriendHandle')}
                value={secondary}
                onChange={setSecondary}
              />
            </Stack>
          )}
        </Stack>
      </Modal>
    );
  }

  if (active === 'providers') {
    return (
      <Modal
        open
        title={t('locConnectedNetworks')}
        onOpenChange={(next) => {
          if (!next) onClose();
        }}
        footer={<Button onClick={onClose}>{t('locClose')}</Button>}
      >
        <Stack gapPx={12} style={{ layout: { width: pct(100) } }}>
          {state.providers.map((p) => (
            <Box
              key={p.id}
              style={{
                layout: { width: pct(100), padding: insets(12) },
                corners: corners(12, 'superellipse', 1.4),
                material: new SolidMaterial(colorToken('surfaceSecondary', 0.72)),
                border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
              }}
            >
              <Row justify="between" align="center" gapPx={12}>
                <Stack gapPx={2} style={{ layout: { minWidth: px(0), flexGrow: 1 } }}>
                  <Text size={13.5} weight={600}>
                    {t(NETWORKS[p.id][0])}
                  </Text>
                  <Text size={11.5} tone="secondary">
                    {t(NETWORKS[p.id][1])}
                  </Text>
                </Stack>
                <Text size={11.5} weight={500} tone={p.connected ? 'accent' : 'secondary'}>
                  {p.off ? t('Off') : p.connected ? t('locConnected') : t('locNotYet')}
                </Text>
              </Row>
            </Box>
          ))}
          <AppleAuthDiagnosticsPanel
            session={session}
            provider={session.nativeApple()}
            diagnostics={state.providers.find((p) => p.id === 'apple-bridge')?.diagnostics}
          />
        </Stack>
      </Modal>
    );
  }

  if (active === 'notifications') {
    return (
      <Modal
        open
        title={t('locCustomNotif')}
        onOpenChange={(next) => {
          if (!next) onClose();
        }}
        footer={<Button onClick={onClose}>{t('locClose')}</Button>}
      >
        <Section>
          <Toggle
            label={t('locNotifFriend')}
            isOn={state.me.notifyFriendArrival}
            onIsOnChange={(notifyFriendArrival) => session.updateMe({ notifyFriendArrival })}
          />
          <Toggle
            label={t('locNotifSeparation')}
            isOn={state.me.notifySeparationAlerts}
            onIsOnChange={(notifySeparationAlerts) => session.updateMe({ notifySeparationAlerts })}
          />
          <Toggle
            label={t('locNotifOffline')}
            isOn={state.me.notifyOfflineRelay}
            onIsOnChange={(notifyOfflineRelay) => session.updateMe({ notifyOfflineRelay })}
          />
        </Section>
      </Modal>
    );
  }

  return null;
}
