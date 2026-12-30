/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, SolidMaterial } from '@kgx/ir';
import {
  Box,
  Button,
  Input,
  KgxIcon,
  Modal,
  Picker,
  Row,
  Section,
  Stack,
  Text,
  Toggle,
} from '@kgx/ui';
import { useTranslation } from '../../locale/i18n.js';
import type { LocatorSession, LocatorState } from './session.js';
import type { DeviceForm, ItemForm } from './types.js';

export type LocatorModalKind = 'none' | 'add' | 'providers' | 'notifications' | 'help-friend';

export function LocatorModals({
  active,
  onClose,
  onOpenProviders,
  session,
  state,
}: {
  readonly active: LocatorModalKind;
  readonly onClose: () => void;
  readonly onOpenProviders: () => void;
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
        onOpenChange={onClose}
        footer={
          <Row gapPx={8} justify="end">
            <Button onClick={onClose}>{t('locClose')}</Button>
            <Button
              variant="filled"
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
            <Button size="sm" variant="glass" onClick={onOpenProviders}>
              {t('locAddProvider')}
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
                  { value: 'keys', label: 'Keys' },
                  { value: 'backpack', label: 'Backpack' },
                  { value: 'luggage', label: 'Luggage' },
                  { value: 'wallet', label: 'Wallet' },
                  { value: 'tag', label: 'BLE Tag' },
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
                  { value: 'desktop', label: 'Linux Desktop' },
                  { value: 'laptop', label: 'Linux Laptop' },
                  { value: 'tablet', label: 'Tablet' },
                  { value: 'phone', label: 'Phone' },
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
        onOpenChange={onClose}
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
              <Stack gapPx={8}>
                <Row justify="between" align="center">
                  <Row gapPx={8} align="center">
                    <KgxIcon
                      name={p.id === 'yuzu-findd' ? 'radio' : 'globe'}
                      size={16}
                      color={colorToken(p.connected ? 'success' : 'textSecondary')}
                    />
                    <Text size={13.5} weight={600}>
                      {p.name}
                    </Text>
                  </Row>
                  <Text
                    size={11.5}
                    weight={600}
                    style={{
                      typography: {
                        color: colorToken(
                          p.connected ? 'success' : p.installed ? 'textSecondary' : 'warning',
                        ),
                      },
                    }}
                  >
                    {p.connected
                      ? t('locConnected')
                      : p.installed
                        ? t('locStandby')
                        : t('locNotInstalled')}
                  </Text>
                </Row>

                {p.detail && (
                  <Text size={11.5} tone="secondary">
                    {p.detail}
                  </Text>
                )}

                {p.installHint && (
                  <Text size={11} tone="secondary">
                    {p.installHint}
                  </Text>
                )}

                {p.id === 'yuzu-findd' && (
                  <Toggle
                    label={t('locOfflineBeacon')}
                    isOn={p.offlineBeaconReady !== false}
                    onIsOnChange={(offlineBeacon) =>
                      void session.configureProvider('yuzu-findd', { offlineBeacon })
                    }
                  />
                )}

                {p.id === 'apple-bridge' && (
                  <Stack gapPx={6}>
                    <Toggle
                      label={t('locExperimentalTitle')}
                      isOn={p.experimentalEmulation === true}
                      onIsOnChange={(experimentalEmulation) =>
                        void session.configureProvider('apple-bridge', { experimentalEmulation })
                      }
                    />
                    <Text size={10.5} tone="secondary">
                      {t('locExperimentalWarn')}
                    </Text>
                  </Stack>
                )}

                {!p.connected && (
                  <Button
                    size="sm"
                    onClick={() => void session.configureProvider(p.id, { connected: true })}
                  >
                    {t('locInstallConfigure')}
                  </Button>
                )}
              </Stack>
            </Box>
          ))}
        </Stack>
      </Modal>
    );
  }

  if (active === 'notifications') {
    return (
      <Modal
        open
        title={t('locCustomNotif')}
        onOpenChange={onClose}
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

  return (
    <Modal
      open
      title={t('locHelpFriend')}
      onOpenChange={onClose}
      footer={<Button onClick={onClose}>{t('locClose')}</Button>}
    >
      <Stack gapPx={12}>
        <Text size={12.5} tone="secondary">
          {t('locHelpFriendDesc')}
        </Text>
        <Button
          variant="filled"
          onClick={() => {
            if (typeof globalThis.open === 'function') {
              globalThis.open('about:blank', '_blank', 'noopener,noreferrer');
            }
            onClose();
          }}
        >
          {t('locOpenWebPortal')}
        </Button>
      </Stack>
    </Modal>
  );
}
