/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { px } from '@kgx/ir';
import { Button, Input, Row, Section, Stack, Text, Toggle } from '@kgx/ui';
import { useLocalize, useTranslation } from '../../../../locale/i18n.js';
import { newId } from '../../../notes/text/types.js';
import { isAddress } from '../../library/people.js';
import type { Account, Server } from '../../library/types.js';
import type { MailSession } from '../../session.js';
import { Pick, useLook, useMail } from '../parts.js';

/** Where the servers of an address most often are. */
const guess = (address: string, what: string): string => {
  const [, host = ''] = address.split('@');
  return host === '' ? '' : `${what}.${host}`;
};
const NEW: Account = {
  id: '',
  name: '',
  person: '',
  address: '',
  aliases: [],
  kind: 'here',
  user: '',
  incoming: null,
  outgoing: null,
  on: true,
  signature: null,
};
const IMAP: Server = { host: '', port: 993, secure: 'tls' };
const SMTP: Server = { host: '', port: 465, secure: 'tls' };
const JMAP: Server = { host: '', port: 443, secure: 'tls' };

function ServerFields({
  title,
  server,
  hint,
  ports,
  onChange,
}: {
  readonly title: string;
  readonly server: Server;
  readonly hint: string;
  readonly ports: Readonly<Record<Server['secure'], number>> | null;
  readonly onChange: (server: Server) => void;
}) {
  const t = useTranslation();
  return (
    <Section header={title}>
      <Row gapPx={8}>
        <Input
          style={{ layout: { flexGrow: 1 } }}
          aria-label={t('Host name')}
          placeholder={hint || t('Host name')}
          value={server.host}
          onChange={(host) => onChange({ ...server, host: host.trim() })}
        />
        <Input
          type="number"
          style={{ layout: { width: px(84) } }}
          aria-label={t('Port')}
          value={String(server.port)}
          onChange={(port) => onChange({ ...server, port: Number(port) || 0 })}
        />
      </Row>
      {ports && (
        <Pick<Server['secure']>
          label={t('Security')}
          selection={server.secure}
          options={[
            { value: 'tls', label: 'TLS' },
            { value: 'start', label: 'STARTTLS' },
          ]}
          onSelectionChange={(secure) => onChange({ ...server, secure, port: ports[secure] })}
        />
      )}
    </Section>
  );
}

/** An account that is added, or changed. */
export function AccountEditor({
  session,
  account,
  onDone,
}: {
  readonly session: MailSession;
  readonly account: Account | null;
  readonly onDone: () => void;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const kinds = session.host.accounts?.kinds ?? ['here'];
  const [draft, setDraft] = React.useState<Account>(
    () => account ?? { ...NEW, id: newId(), kind: kinds[0] ?? 'here' },
  );
  const [password, setPassword] = React.useState('');
  const [state, setState] = React.useState<{ busy: boolean; trouble: string }>({
    busy: false,
    trouble: '',
  });
  const { kind, address, person } = draft;
  const change = (next: Partial<Account>): void => setDraft((now) => ({ ...now, ...next }));
  const incoming = draft.incoming ?? (kind === 'jmap' ? JMAP : IMAP);
  const outgoing = draft.outgoing ?? SMTP;
  const servers = kind !== 'here';
  const whole =
    isAddress(address) && person.trim() !== '' && (account !== null || !servers || password !== '');
  const save = async (): Promise<void> => {
    setState({ busy: true, trouble: '' });
    const known = (server: Server, what: string): Server =>
      server.host === '' ? { ...server, host: guess(address, what) } : server;
    try {
      await session.office.account(
        {
          ...draft,
          address: address.trim(),
          person: person.trim(),
          name: draft.name.trim() || address.trim(),
          user: draft.user.trim() || address.trim(),
          incoming: servers ? known(incoming, kind === 'jmap' ? 'jmap' : 'imap') : null,
          outgoing: kind === 'imap' ? known(outgoing, 'smtp') : null,
        },
        password,
      );
      onDone();
    } catch (error) {
      setState({ busy: false, trouble: error instanceof Error ? error.message : String(error) });
    }
  };
  return (
    <Stack gapPx={12}>
      {kinds.length > 1 && account === null && (
        <Pick<Account['kind']>
          label={t('Account Type')}
          selection={kind}
          options={kinds.map((one) => ({
            value: one,
            label: one === 'here' ? t('On This Computer') : one.toUpperCase(),
          }))}
          onSelectionChange={(next) => change({ kind: next, incoming: null, outgoing: null })}
        />
      )}
      <Section header={t('Account Information')}>
        <Input
          fullWidth
          autoFocus
          aria-label={t('Full Name')}
          placeholder={t('Full Name')}
          value={person}
          onChange={(next) => change({ person: next })}
        />
        <Input
          fullWidth
          type="email"
          aria-label={t('Email Address')}
          placeholder={t('Email Address')}
          value={address}
          onChange={(next) => change({ address: next })}
        />
        <Input
          fullWidth
          aria-label={t('Description')}
          placeholder={t('Description')}
          value={localize(draft.name)}
          onChange={(name) => change({ name })}
        />
        {servers && (
          <>
            <Input
              fullWidth
              aria-label={t('User Name')}
              placeholder={address || t('User Name')}
              value={draft.user}
              onChange={(user) => change({ user })}
            />
            <Input
              fullWidth
              type="password"
              autoComplete="off"
              aria-label={t('Password')}
              placeholder={account ? t('Unchanged') : t('Password')}
              value={password}
              onChange={setPassword}
            />
          </>
        )}
      </Section>
      {servers && (
        <ServerFields
          title={t('Incoming Mail Server')}
          server={incoming}
          hint={guess(address, kind === 'jmap' ? 'jmap' : 'imap')}
          ports={kind === 'jmap' ? null : { tls: 993, start: 143 }}
          onChange={(next) => change({ incoming: next })}
        />
      )}
      {kind === 'imap' && (
        <ServerFields
          title={t('Outgoing Mail Server')}
          server={outgoing}
          hint={guess(address, 'smtp')}
          ports={{ tls: 465, start: 587 }}
          onChange={(next) => change({ outgoing: next })}
        />
      )}
      {state.trouble !== '' && (
        <Text size={12} tone="critical" role="alert">
          {t('This did not work: {reason}', { reason: state.trouble })}
        </Text>
      )}
      <Row justify="end">
        <Button onClick={onDone}>{t('Cancel')}</Button>
        <Button variant="primary" disabled={!whole || state.busy} onClick={() => void save()}>
          {t(state.busy ? 'Checking…' : account ? 'Save' : 'Add Account')}
        </Button>
      </Row>
    </Stack>
  );
}

export function AccountsPage({ session }: { readonly session: MailSession }): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const { accounts, signatures } = useMail(session);
  const { account: edited } = useLook(session);
  const known = accounts.find(({ id }) => id === edited) ?? null;
  const edit = (id: string | null): void => session.set({ account: id });
  const [none, setNone] = React.useState(accounts.length === 0);
  if (known || edited === 'new' || (none && accounts.length === 0))
    return (
      <AccountEditor
        key={edited}
        session={session}
        account={known}
        onDone={() => {
          setNone(false);
          edit(null);
        }}
      />
    );
  return (
    <Stack gapPx={12}>
      {accounts.map((account) => (
        <Section key={account.id} header={localize(account.name)}>
          <Toggle
            label={account.address}
            description={
              account.kind === 'here' ? t('On This Computer') : account.kind.toUpperCase()
            }
            isOn={account.on}
            onIsOnChange={(on) =>
              session.store.set((library) => ({
                ...library,
                accounts: library.accounts.map((one) =>
                  one.id === account.id ? { ...one, on } : one,
                ),
              }))
            }
          />
          <Pick<string>
            label={t('Signature:')}
            selection={account.signature ?? 'none'}
            options={[
              { value: 'none', label: t('None') },
              ...signatures
                .filter((one) => one.account === null || one.account === account.id)
                .map(({ id, name }) => ({ value: id, label: localize(name) })),
            ]}
            onSelectionChange={(id) =>
              session.store.set((library) => ({
                ...library,
                accounts: library.accounts.map((one) =>
                  one.id === account.id ? { ...one, signature: id === 'none' ? null : id } : one,
                ),
              }))
            }
          />
          <Row justify="end">
            <Button
              size="sm"
              destructive
              onClick={() =>
                session.set({ dialog: { kind: 'remove-account', account: account.id } })
              }
            >
              {t('Remove…')}
            </Button>
            <Button size="sm" onClick={() => edit(account.id)}>
              {t('Edit…')}
            </Button>
          </Row>
        </Section>
      ))}
      <Row justify="end">
        <Button onClick={() => edit('new')}>{t('Add Account…')}</Button>
      </Row>
    </Stack>
  );
}
