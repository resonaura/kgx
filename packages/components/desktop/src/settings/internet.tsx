/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, insets, px } from '@kgx/ir';
import { Box, Button, KgxIcon, Pressable, Row, Section, Stack, Text } from '@kgx/ui';
import type { Value } from '../core/value.js';
import { useLocalize, useTranslation } from '../locale/i18n.js';
import { Face } from '../programs/mail/view/parts.js';
import type { SettingsPage } from '../programs/settings.js';

/** An account that programs of this computer use. */
export interface InternetAccount {
  readonly id: string;
  readonly name: string;
  readonly address: string;
  /** Whether it is used now. */
  readonly on: boolean;
}

/** The accounts belong to the program that uses them. It is the only one that changes them. */
export interface InternetAccountsPort extends Pick<
  Value<readonly InternetAccount[]>,
  'state' | 'subscribe'
> {
  /** Shows an account in its program; without one a new account is begun. */
  readonly open: (id?: string) => void;
}

function AccountRow({ account, open }: { account: InternetAccount; open: () => void }) {
  const t = useTranslation();
  const localize = useLocalize();
  const name = localize(account.name);
  return (
    <Pressable
      ariaLabel={`${name}, ${account.address}`}
      onActivate={open}
      style={{ layout: { padding: insets(6, 0) } }}
    >
      <Row gapPx={10}>
        <Face who={{ name, address: account.address }} />
        <Box style={{ layout: { flexGrow: 1, width: px(0) } }}>
          <Text size={13} style={{ typography: { maxLines: 1 } }}>
            {name}
          </Text>
          <Text size={11} tone="secondary" style={{ typography: { maxLines: 1 } }}>
            {[account.address === name ? '' : account.address, t(account.on ? 'Mail' : 'Inactive')]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        </Box>
        <KgxIcon name="chevron-right" size={14} color={colorToken('textMuted')} />
      </Row>
    </Pressable>
  );
}

export function InternetAccountsPage({ port }: { readonly port: InternetAccountsPort }) {
  const t = useTranslation();
  const accounts = React.useSyncExternalStore(port.subscribe, port.state, port.state);
  return (
    <Stack gapPx={12}>
      <Section>
        {accounts.map((account) => (
          <AccountRow key={account.id} account={account} open={() => port.open(account.id)} />
        ))}
        {accounts.length === 0 && (
          <Box style={{ layout: { padding: insets(14, 10) } }}>
            <Text size={13} tone="secondary" style={{ typography: { align: 'center' } }}>
              {t('No Accounts')}
            </Text>
          </Box>
        )}
      </Section>
      <Row justify="end">
        <Button onClick={() => port.open()}>{t('Add Account…')}</Button>
      </Row>
    </Stack>
  );
}

/** The page for the settings of a desktop that has such accounts. */
export const internetPage = (port: InternetAccountsPort): SettingsPage => ({
  id: 'Internet Accounts',
  label: 'Internet Accounts',
  icon: 'mail',
  content: <InternetAccountsPage port={port} />,
});
