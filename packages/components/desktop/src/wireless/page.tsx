/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, px, SolidMaterial } from '@kgx/ir';
import type { WifiNetwork } from '@kgx/shell';
import { Box, Button, Picker, Row, Section, Stack, Text } from '@kgx/ui';
import type { WifiPort } from '../core/ports.js';
import { useTranslation, type Message } from '../locale/i18n.js';
import { Ask } from '../programs/ask.js';
import type { PageProps } from '../programs/settings.js';
import { PageSwitch } from '../settings/header.js';
import { usePort } from '../view/context.js';
import { AdvancedDialog, DetailsDialog, OtherDialog, PasswordDialog } from './dialogs.js';
import { NetworkRow, NetworkSigns, type MenuEntry } from './rows.js';
import { ASK_HOTSPOTS, ASK_NETWORKS, sortNetworks, type WifiWishes } from './wifi.js';

const NETWORKS: Readonly<Record<WifiWishes['networks'], readonly [Message, Message]>> = {
  off: ['off', 'wifiAskOffHint'],
  notify: ['wifiNotify', 'wifiAskNotifyHint'],
  ask: ['wifiAskFirst', 'wifiAskHint'],
};
const HOTSPOTS: Readonly<Record<WifiWishes['hotspots'], Message>> = {
  never: 'wifiNever',
  ask: 'wifiAskToJoin',
  automatic: 'auto',
};
/** The list is looked through again while the person looks at it. */
const SCAN_EVERY_MS = 15_000;

type Open =
  | { readonly kind: 'other' | 'advanced' }
  | { readonly kind: 'details' | 'forget'; readonly name: string };

export function WifiPage({
  port,
  copy,
  alone = false,
  state: { wishes },
  change,
}: PageProps & {
  readonly port: WifiPort;
  readonly copy?: (text: string) => void;
  /** No shell is around to ask for passwords. */
  readonly alone?: boolean;
}) {
  const t = useTranslation();
  const wifi = usePort(port);
  const [open, show] = React.useState<Open>();
  const [note, tell] = React.useState('');
  const { more } = port;
  const { enabled, available, saved = [] } = wifi;
  const wish = (next: Partial<WifiWishes>): void =>
    change({ wishes: { wifi: { ...wishes.wifi, ...next } } });
  React.useEffect(() => {
    if (!more || !enabled) return undefined;
    more.scan();
    const timer = setInterval(more.scan, SCAN_EVERY_MS);
    return () => clearInterval(timer);
  }, [more, enabled]);
  const { connected, hotspots, known, others } = sortNetworks(wifi, wishes.wifi.legacy);
  const close = (): void => show(undefined);
  const attempt = (work: Promise<unknown>): void => {
    tell('');
    work.catch(() => tell(t('wifiFailed')));
  };

  const savedEntries = (name: string): readonly MenuEntry[] => {
    const network = saved.find((one) => one.name === name);
    if (!more || !network) return [];
    const secret = network.security !== 'none' && network.security !== 'owe';
    return [
      {
        id: 'auto',
        label: t('wifiAuto'),
        checked: network.autoJoin,
        act: () => attempt(more.setAutoJoin(name, !network.autoJoin)),
      },
      ...(copy && secret
        ? [
            {
              id: 'copy',
              label: t('wifiCopy'),
              act: () =>
                attempt(
                  more.password(name).then((password) => {
                    if (password === undefined) throw new Error('No password is saved');
                    copy(password);
                  }),
                ),
            },
          ]
        : []),
      { id: 'details', label: t('wifiDetails'), act: () => show({ kind: 'details', name }) },
      {
        id: 'forget',
        label: t('wifiForget'),
        danger: true,
        act: () => show({ kind: 'forget', name }),
      },
    ];
  };
  const entriesOf = (network: WifiNetwork): readonly MenuEntry[] => {
    if (!more) return [];
    const mine = savedEntries(network.name);
    const join = { id: 'join', label: t('wifiJoin'), act: () => port.connect(network.id) };
    const leave = { id: 'leave', label: t('wifiLeave'), act: more.leave };
    return [network.connected ? leave : join, ...mine];
  };
  const list = (header: string, networks: readonly WifiNetwork[]) =>
    networks.length > 0 && (
      <Section header={header}>
        {networks.map((network) => (
          <NetworkRow
            key={network.id}
            network={network}
            entries={entriesOf(network)}
            onJoin={() => port.connect(network.id)}
          />
        ))}
      </Section>
    );

  return (
    <>
      <Section>
        <PageSwitch
          page="Wi-Fi"
          label={t('wifi')}
          hint={t(available ? 'wifiHint' : 'unavailable')}
          isOn={enabled}
          disabled={!available}
          onChange={port.enable}
        />
        {connected && (
          <Row dataKind="wifi-connected" gapPx={12} align="center" justify="between">
            <Stack gapPx={3} style={{ layout: { minWidth: px(0), flexShrink: 1 } }}>
              <Text size={13} weight={500} style={{ typography: { truncate: true } }}>
                {connected.name}
              </Text>
              <Row gapPx={6} align="center">
                <Box
                  ariaHidden
                  style={{
                    layout: { width: px(8), height: px(8) },
                    corners: corners(4, 'round'),
                    material: new SolidMaterial(colorToken('success')),
                  }}
                />
                <Text size={12} tone="secondary">
                  {t('connected')}
                </Text>
              </Row>
            </Stack>
            <Row gapPx={12} align="center">
              <NetworkSigns network={connected} />
              {more && (
                <Button size="sm" onClick={() => show({ kind: 'details', name: connected.name })}>
                  {t('wifiDetailsOpen')}
                </Button>
              )}
            </Row>
          </Row>
        )}
      </Section>
      {note !== '' && (
        <Text size={12} tone="critical" role="alert">
          {note}
        </Text>
      )}
      {enabled && (
        <>
          {list(t('Personal Hotspots'), hotspots)}
          {list(t('known'), known)}
          {list(t('Other Networks'), others)}
          {wifi.scanning && (
            <Text size={12} tone="secondary" role="status">
              {t('Looking for networks…')}
            </Text>
          )}
        </>
      )}
      {more && enabled && (
        <Row justify="end">
          <Button size="sm" onClick={() => show({ kind: 'other' })}>
            {t('wifiOtherOpen')}
          </Button>
        </Row>
      )}
      {more && (
        <>
          <Section>
            <Picker<WifiWishes['networks']>
              label={t('wifiAskNetworks')}
              description={t(NETWORKS[wishes.wifi.networks][1])}
              selection={wishes.wifi.networks}
              options={ASK_NETWORKS.map((value) => ({ value, label: t(NETWORKS[value][0]) }))}
              onSelectionChange={(networks) => wish({ networks })}
            />
            <Picker<WifiWishes['hotspots']>
              label={t('wifiAskHotspots')}
              description={t('wifiHotspotsHint')}
              selection={wishes.wifi.hotspots}
              options={ASK_HOTSPOTS.map((value) => ({ value, label: t(HOTSPOTS[value]) }))}
              onSelectionChange={(next) => wish({ hotspots: next })}
            />
          </Section>
          <Row justify="end">
            <Button size="sm" onClick={() => show({ kind: 'advanced' })}>
              {t('wifiAdvancedOpen')}
            </Button>
          </Row>
        </>
      )}
      {alone && more && wifi.asking && (
        <PasswordDialog key={wifi.asking.network.name} {...wifi.asking} more={more} />
      )}
      {more && open?.kind === 'other' && <OtherDialog more={more} onClose={close} />}
      {more && open?.kind === 'details' && (
        <DetailsDialog
          key={open.name}
          name={open.name}
          saved={saved.find(({ name }) => name === open.name)}
          connected={connected?.name === open.name}
          more={more}
          onForget={() => show({ kind: 'forget', name: open.name })}
          onClose={close}
        />
      )}
      {more && open?.kind === 'advanced' && (
        <AdvancedDialog
          saved={saved}
          address={wifi.address}
          wishes={wishes.wifi}
          wish={wish}
          entriesOf={({ name }) => savedEntries(name)}
          onClose={close}
        />
      )}
      {more && open?.kind === 'forget' && (
        <Ask
          title={t('wifiForgetOf', { name: open.name })}
          description={t('wifiForgetHint')}
          confirm={t('wifiForget')}
          cancel={t('cancel')}
          destructive
          onClose={close}
          onConfirm={() => {
            attempt(more.forget(open.name));
            close();
          }}
        />
      )}
    </>
  );
}
