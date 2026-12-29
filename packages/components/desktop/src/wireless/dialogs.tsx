/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { px } from '@kgx/ir';
import { LockIcon, type SavedWifi, type WifiNetwork, type WifiSecurity } from '@kgx/shell';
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
  SecureField,
  Stack,
  Text,
  Toggle,
} from '@kgx/ui';
import { useTranslation, type Message } from '../locale/i18n.js';
import { Ask } from '../programs/ask.js';
import { MoreMenu, type MenuEntry } from './rows.js';
import {
  passwordFits,
  WIFI_ADDRESSES,
  WIFI_SECURITIES,
  type WifiAddress,
  type WifiDetails,
  type WifiMore,
  type WifiWishes,
} from './wifi.js';

const SECURITY: Readonly<Record<WifiSecurity, Message>> = {
  none: 'wifiOpen',
  owe: 'wifiOwe',
  wep: 'wifiWep',
  wpa2: 'wifiWpa2',
  'wpa2-wpa3': 'wifiMixed',
  wpa3: 'wifiWpa3',
  enterprise: 'wifiEnterprise',
};
const ADDRESS: Readonly<Record<WifiAddress, Message>> = {
  off: 'off',
  fixed: 'wifiFixed',
  rotating: 'wifiRotating',
};

/** Runs what may fail once at a time, and tells when it did. */
function useAttempt() {
  const [state, set] = React.useState<'idle' | 'busy' | 'failed'>('idle');
  const alive = React.useRef(true);
  React.useEffect(() => {
    alive.current = true;
    return () => void (alive.current = false);
  }, []);
  const run = (work: () => Promise<void>, then: () => void): void => {
    set('busy');
    work().then(
      () => {
        if (alive.current) then();
      },
      () => {
        if (alive.current) set('failed');
      },
    );
  };
  return { busy: state === 'busy', failed: state === 'failed', run };
}

const needsPassword = (security: WifiSecurity): boolean =>
  security !== 'none' && security !== 'owe';

/** Asks for the password of a network that is near. */
export function PasswordDialog({
  network,
  wrong,
  more,
}: {
  readonly network: WifiNetwork;
  readonly wrong: boolean;
  readonly more: WifiMore;
}) {
  const t = useTranslation();
  const [password, type] = React.useState('');
  const { busy, failed, run } = useAttempt();
  const { name, security = 'wpa2' } = network;
  const ready = !busy && passwordFits(security, password);
  const join = (): void => {
    if (ready) run(() => more.join({ name, security, password }), more.dismiss);
  };
  return (
    <Ask
      title={t('wifiPasswordOf', { name })}
      confirm={t(busy ? 'wifiJoining' : 'wifiJoin')}
      cancel={t('cancel')}
      disabled={!ready}
      onConfirm={join}
      onClose={more.dismiss}
    >
      <Stack gapPx={8}>
        <SecureField
          autoFocus
          autoComplete="off"
          value={password}
          disabled={busy}
          aria-label={t('password')}
          placeholder={t('password')}
          onChange={type}
          onSubmit={join}
        />
        {(failed || (wrong && !busy)) && (
          <Text size={12} tone="critical" role="alert">
            {t('wifiRefused')}
          </Text>
        )}
      </Stack>
    </Ask>
  );
}

/** A network that is not in the list: far away, or one that does not tell its name. */
export function OtherDialog({
  more,
  onClose,
}: {
  readonly more: WifiMore;
  readonly onClose: () => void;
}) {
  const t = useTranslation();
  const [name, call] = React.useState('');
  const [security, protect] = React.useState<WifiSecurity>('wpa2-wpa3');
  const [password, type] = React.useState('');
  const { busy, failed, run } = useAttempt();
  const ready = !busy && name !== '' && passwordFits(security, password);
  const join = (): void => {
    if (!ready) return;
    const secret = needsPassword(security) ? { password } : {};
    run(() => more.join({ name, security, hidden: true, ...secret }), onClose);
  };
  return (
    <Ask
      title={t('wifiOther')}
      description={t('wifiOtherHint')}
      confirm={t(busy ? 'wifiJoining' : 'wifiJoin')}
      cancel={t('cancel')}
      disabled={!ready}
      onConfirm={join}
      onClose={onClose}
    >
      <Stack gapPx={10}>
        <Input
          autoFocus
          value={name}
          aria-label={t('wifiName')}
          placeholder={t('wifiName')}
          onChange={call}
        />
        <Picker<WifiSecurity>
          label={t('wifiSecurity')}
          selection={security}
          options={WIFI_SECURITIES.map((value) => ({ value, label: t(SECURITY[value]) }))}
          onSelectionChange={protect}
        />
        {needsPassword(security) && (
          <SecureField
            autoComplete="off"
            value={password}
            aria-label={t('password')}
            placeholder={t('password')}
            onChange={type}
            onSubmit={join}
          />
        )}
        {failed && (
          <Text size={12} tone="critical" role="alert">
            {t('wifiRefused')}
          </Text>
        )}
      </Stack>
    </Ask>
  );
}

/** One network: what it sees of this computer, and where it leads. */
export function DetailsDialog({
  name,
  saved,
  connected,
  more,
  onForget,
  onClose,
}: {
  readonly name: string;
  readonly saved: SavedWifi | undefined;
  readonly connected: boolean;
  readonly more: WifiMore;
  readonly onForget: () => void;
  readonly onClose: () => void;
}) {
  const t = useTranslation();
  const [details, show] = React.useState<WifiDetails>();
  const [turn, again] = React.useReducer((count: number) => count + 1, 0);
  const { busy, failed, run } = useAttempt();
  React.useEffect(() => {
    let here = true;
    more.details(name).then(
      (next) => {
        if (here) show(next);
      },
      () => {
        if (here) show({ privacy: 'off' });
      },
    );
    return () => void (here = false);
  }, [more, name, turn]);
  return (
    <Modal
      open
      title={name}
      onOpenChange={onClose}
      footer={
        <Row gapPx={8} justify="end">
          {saved && (
            <Button destructive onClick={onForget}>
              {t('wifiForget')}
            </Button>
          )}
          {connected && (
            <Button
              onClick={() => {
                more.leave();
                onClose();
              }}
            >
              {t('wifiLeave')}
            </Button>
          )}
          <Button variant="primary" onClick={onClose}>
            {t('done')}
          </Button>
        </Row>
      }
    >
      <Form formStyle="grouped">
        {saved && (
          <Section>
            <Toggle
              label={t('wifiAuto')}
              isOn={saved.autoJoin}
              onIsOnChange={(on) => run(() => more.setAutoJoin(name, on), again)}
            />
            <LabeledContent label={t('wifiSecurity')} value={t(SECURITY[saved.security])} />
          </Section>
        )}
        {details && saved && (
          <Section footer={t('wifiPrivateHint')}>
            <Picker<WifiAddress>
              label={t('wifiPrivate')}
              selection={details.privacy}
              disabled={busy}
              options={WIFI_ADDRESSES.map((value) => ({ value, label: t(ADDRESS[value]) }))}
              onSelectionChange={(next) => run(() => more.setPrivacy(name, next), again)}
            />
            {details.address && <LabeledContent label={t('wifiAddress')} value={details.address} />}
          </Section>
        )}
        {details?.ip && (
          <Section>
            <LabeledContent label={t('wifiIp')} value={details.ip} />
            {details.router && <LabeledContent label={t('wifiRouter')} value={details.router} />}
            {details.dns && details.dns.length > 0 && (
              <LabeledContent label={t('wifiDns')} value={details.dns.join(', ')} />
            )}
          </Section>
        )}
        {failed && (
          <Text size={12} tone="critical" role="alert">
            {t('wifiFailed')}
          </Text>
        )}
      </Form>
    </Modal>
  );
}

/** Every network that the computer remembers, near or not. */
export function AdvancedDialog({
  saved,
  address,
  wishes,
  wish,
  entriesOf,
  onClose,
}: {
  readonly saved: readonly SavedWifi[];
  readonly address: string | undefined;
  readonly wishes: WifiWishes;
  readonly wish: (change: Partial<WifiWishes>) => void;
  readonly entriesOf: (network: SavedWifi) => readonly MenuEntry[];
  readonly onClose: () => void;
}) {
  const t = useTranslation();
  const sorted = [...saved].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <Modal
      open
      title={t('wifiAdvanced')}
      onOpenChange={onClose}
      footer={
        <Row justify="end">
          <Button variant="primary" onClick={onClose}>
            {t('done')}
          </Button>
        </Row>
      }
    >
      <Form formStyle="grouped">
        <Section>
          <Toggle
            label={t('wifiLegacy')}
            description={t('wifiLegacyHint')}
            isOn={wishes.legacy}
            onIsOnChange={(legacy) => wish({ legacy })}
          />
          {address && <LabeledContent label={t('wifiMac')} value={address} />}
        </Section>
        <Section header={t('known')}>
          {sorted.length === 0 && <Text tone="secondary">{t('wifiNoneSaved')}</Text>}
          {sorted.map((network) => (
            <Row key={network.name} dataKind="wifi-saved" gapPx={8} align="center">
              <Box ariaHidden style={{ layout: { width: px(14), flexShrink: 0 } }}>
                {needsPassword(network.security) && <LockIcon />}
              </Box>
              <Box style={{ layout: { width: px(0), flexGrow: 1 } }}>
                <Text size={13} style={{ typography: { truncate: true } }}>
                  {network.name}
                </Text>
              </Box>
              <Box style={{ layout: { width: px(0), flexGrow: 1 } }}>
                <Text size={13} tone="secondary">
                  {t(SECURITY[network.security])}
                </Text>
              </Box>
              <MoreMenu name={network.name} entries={entriesOf(network)} />
            </Row>
          ))}
        </Section>
      </Form>
    </Modal>
  );
}
