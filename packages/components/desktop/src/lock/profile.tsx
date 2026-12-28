/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useTranslation, useLocalize } from '../locale/i18n.js';
import * as React from 'react';
import { corners, insets, px } from '@kgx/ir';
import { Button, Input, LabeledContent, Pressable, Row, Section, Stack, Text } from '@kgx/ui';
import { AvatarPickerModal } from './picker.js';
import { UserList } from './users.js';
import { UserAvatar } from './avatar.js';
import type { WebPlatformLockAdapter } from './web.js';
import type { Account } from './ports.js';

const FIELD = { layout: { width: px(220) } };
const END = { layout: { justifyContent: 'end' as const } };

export function UserAvatarSettings({ platform }: { platform: WebPlatformLockAdapter }) {
  const user = React.useSyncExternalStore(
    platform.profile.subscribe,
    platform.profile.state,
    platform.profile.state,
  );
  return (
    <>
      <ProfileEditor key={user.id} platform={platform} />
      <UserList key={'list-' + user.id} platform={platform} />
    </>
  );
}
function ProfileEditor({ platform }: { platform: WebPlatformLockAdapter }) {
  const t = useTranslation();
  const localize = useLocalize();

  const profile = platform.profile;
  const user = React.useSyncExternalStore(profile.subscribe, profile.state, profile.state);
  const [name, rename] = React.useState(user.name);
  const [open, show] = React.useState(false);
  const [current, old] = React.useState('');
  const [next, change] = React.useState('');
  const [hint, edit] = React.useState(user.hint ?? '');
  const [message, report] = React.useState('');
  const [busy, wait] = React.useState(false);
  function save(account: Account) {
    try {
      profile.update?.(account);
      show(false);
      report('Saved');
    } catch {
      report('Could not save your profile. Check browser storage.');
    }
  }
  async function update() {
    wait(true);
    try {
      await platform.change(current, next, hint);
      change('');
      report('Password changed.');
    } catch (error) {
      report(error instanceof Error ? error.message : t('Unable to change password.'));
    } finally {
      old('');
      wait(false);
    }
  }
  return (
    <>
      <Section header={t('Your Account')}>
        <Row gapPx={14}>
          <Pressable
            ariaLabel={t('Edit avatar')}
            onActivate={() => show(true)}
            style={{ layout: { padding: insets(0), flexShrink: 0 }, corners: corners(39, 'round') }}
          >
            <UserAvatar account={user} />
          </Pressable>
          <Stack gapPx={2} style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
            <Text size={17} weight={600} style={{ typography: { truncate: true } }}>
              {user.name}
            </Text>
            <Text size={12} tone="secondary">
              {user.id}
            </Text>
          </Stack>
          <Button size="sm" onClick={() => show(true)}>
            {t('Edit avatar')}
          </Button>
        </Row>
        <LabeledContent label={t('Display name')}>
          <Input
            aria-label={t('Display name')}
            value={name}
            maxLength={64}
            onChange={rename}
            style={FIELD}
          />
        </LabeledContent>
        <Row style={END}>
          <Button
            size="sm"
            disabled={!name.trim() || name === user.name}
            onClick={() => save({ ...user, name })}
          >
            {t('Save Name')}
          </Button>
        </Row>
      </Section>
      <Section
        header={t('Change Password')}
        footer={
          user.demo
            ? t('Current demo password is yuzu. Use a unique demo password.')
            : t('This password applies only to this browser demo.')
        }
      >
        <LabeledContent label={t('Current password')}>
          <Input
            type="password"
            aria-label={t('Current password')}
            autoComplete="off"
            value={current}
            onChange={old}
            style={FIELD}
          />
        </LabeledContent>
        <LabeledContent label={t('New password')}>
          <Input
            type="password"
            aria-label={t('New password')}
            autoComplete="new-password"
            value={next}
            onChange={change}
            style={FIELD}
          />
        </LabeledContent>
        <LabeledContent label={t('Password hint')}>
          <Input aria-label={t('Password hint')} value={hint} onChange={edit} style={FIELD} />
        </LabeledContent>
        <Row style={END}>
          <Button
            size="sm"
            loading={busy}
            disabled={!next || !current}
            onClick={() => void update()}
          >
            {t('Change Password')}
          </Button>
        </Row>
      </Section>
      {message && <Text role="status">{localize(message)}</Text>}
      {open && <AvatarPickerModal user={user} save={save} close={() => show(false)} />}
    </>
  );
}
