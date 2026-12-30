/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { Button, Input, LabeledContent, Modal, Row, Section, Stack, Text, Picker } from '@kgx/ui';
import { useTranslation } from '../locale/i18n.js';
import { UserAvatar } from './avatar.js';
import type { WebPlatformLockAdapter } from './web.js';

type Action =
  | { kind: 'userAdded' }
  | { kind: 'autoLogin'; value: boolean }
  | { kind: 'removeUser' | 'switchLogin'; id: string };
/** Another person is another list: what was typed for the last one is gone. */
export function UserAccounts({ platform }: { platform: WebPlatformLockAdapter }) {
  const { id } = React.useSyncExternalStore(platform.profile.subscribe, platform.profile.state);
  return <UserList key={id} platform={platform} />;
}
function UserList({ platform: p }: { platform: WebPlatformLockAdapter }) {
  const t = useTranslation();
  const accounts = React.useSyncExternalStore(p.accounts.subscribe, p.accounts.state);
  const automatic = React.useSyncExternalStore(p.automatic.subscribe, p.automatic.state);
  const user = React.useSyncExternalStore(p.profile.subscribe, p.profile.state);
  const owner = user.id === 'yuzu';
  const [action, show] = React.useState<Action>();
  return (
    <>
      <Section header={t('Users & Groups')} footer={t('demoUser')}>
        {accounts
          .filter((a) => a.id !== user.id)
          .map((a) => (
            <LabeledContent
              key={a.id}
              label={
                <Row gapPx={8}>
                  <UserAvatar account={a} size="small" />
                  <Text>{a.name}</Text>
                </Row>
              }
            >
              <Row gapPx={4}>
                <Button size="sm" onClick={() => show({ kind: 'switchLogin', id: a.id })}>
                  {t('switchLogin')}
                </Button>
                {owner && (
                  <Button size="sm" onClick={() => show({ kind: 'removeUser', id: a.id })}>
                    {t('removeUser')}
                  </Button>
                )}
              </Row>
            </LabeledContent>
          ))}
        {owner && (
          <Row style={{ layout: { justifyContent: 'end' } }}>
            <Button size="sm" onClick={() => show({ kind: 'userAdded' })}>
              {t('userAdded')}
            </Button>
          </Row>
        )}
      </Section>
      {owner && (
        <Section>
          <Picker
            label={t('autoLogin')}
            selection={automatic ? 'owner' : 'off'}
            options={[
              { value: 'off', label: t('Off') },
              { value: 'owner', label: user.name },
            ]}
            onSelectionChange={(value) => show({ kind: 'autoLogin', value: value === 'owner' })}
          />
        </Section>
      )}
      {action && <UserSheet platform={p} action={action} close={() => show(undefined)} />}
    </>
  );
}
function UserSheet({
  platform,
  action,
  close,
}: {
  platform: WebPlatformLockAdapter;
  action: Action;
  close: () => void;
}) {
  const t = useTranslation();
  const [id, login] = React.useState('');
  const [name, rename] = React.useState('');
  const [password, enter] = React.useState('');
  const [next, choose] = React.useState('');
  const [error, fail] = React.useState(false);
  const [busy, wait] = React.useState(false);
  const apply = async () => {
    wait(true);
    try {
      switch (action.kind) {
        case 'userAdded':
          await platform.addUser(id.trim(), name, next, password);
          break;
        case 'switchLogin':
          await platform.switchUser(action.id, password);
          break;
        case 'removeUser':
          await platform.manage(password, { remove: action.id });
          break;
        case 'autoLogin':
          await platform.manage(password, { automatic: action.value });
          break;
      }
      close();
    } catch {
      fail(true);
    } finally {
      wait(false);
    }
  };
  return (
    <Modal
      open
      title={t(action.kind) + ('id' in action ? ' · ' + action.id : '')}
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
      footer={
        <Row gapPx={8}>
          <Button disabled={busy} onClick={close}>
            {t('cancel')}
          </Button>
          <Button
            variant={action.kind === 'removeUser' ? 'danger' : 'primary'}
            loading={busy}
            disabled={
              !password || (action.kind === 'userAdded' && (!name.trim() || !id.trim() || !next))
            }
            onClick={() => void apply()}
          >
            {t(
              action.kind === 'removeUser'
                ? 'Remove'
                : action.kind === 'switchLogin'
                  ? 'Continue'
                  : 'save',
            )}
          </Button>
        </Row>
      }
    >
      <Stack gapPx={10}>
        {action.kind === 'userAdded' && (
          <>
            <Input
              aria-label={t('Display name')}
              placeholder={t('Display name')}
              value={name}
              onChange={rename}
              maxLength={64}
            />
            <Input
              aria-label={t('userName')}
              placeholder={t('userName')}
              value={id}
              onChange={login}
              maxLength={31}
            />
            <Input
              aria-label={t('New password')}
              placeholder={t('New password')}
              autoComplete="new-password"
              type="password"
              value={next}
              onChange={choose}
            />
          </>
        )}
        <Input
          aria-label={t('Password')}
          placeholder={t(action.kind === 'switchLogin' ? 'Password' : 'Current password')}
          autoComplete="off"
          type="password"
          value={password}
          onChange={enter}
        />
        {error && <Text role="alert">{t('userError')}</Text>}
      </Stack>
    </Modal>
  );
}
