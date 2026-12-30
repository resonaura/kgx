/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { Button, Input, Modal, Row, Stack, Text } from '@kgx/ui';
import { useLocalize, useTranslation } from '../../locale/i18n.js';
import type { PeoplePort } from './people.js';

interface SheetProps {
  readonly title: string;
  /** What the button says. */
  readonly action?: string;
  readonly danger?: boolean;
  readonly ready: boolean;
  readonly close: () => void;
  readonly apply: () => Promise<void>;
  readonly children: React.ReactNode;
}
/** A sheet that waits for its answer, and says why when it did not work. */
export function Sheet({
  title,
  action,
  danger = false,
  ready,
  close,
  apply,
  children,
}: SheetProps) {
  const t = useTranslation();
  const localize = useLocalize();
  const [busy, wait] = React.useState(false);
  const [wrong, say] = React.useState('');
  const run = (): void => {
    if (!ready || busy) return;
    wait(true);
    say('');
    apply()
      .then(close, (error: unknown) => say(error instanceof Error ? error.message : String(error)))
      .finally(() => wait(false));
  };
  return (
    <Modal
      open
      size="sm"
      title={title}
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
      footer={
        <Row gapPx={8}>
          <Button disabled={busy} onClick={close}>
            {t('cancel')}
          </Button>
          <Button
            variant={danger ? 'danger' : 'primary'}
            loading={busy}
            disabled={!ready}
            onClick={run}
          >
            {action ?? t('save')}
          </Button>
        </Row>
      }
    >
      <Stack gapPx={10}>
        {children}
        {wrong !== '' && (
          <Text role="alert" size={12} tone="critical">
            {localize(wrong)}
          </Text>
        )}
      </Stack>
    </Modal>
  );
}

export function NameSheet({ people, close }: { people: PeoplePort; close: () => void }) {
  const t = useTranslation();
  const now = people.state().me.name;
  const [name, write] = React.useState(now);
  const next = name.trim();
  return (
    <Sheet
      title={t('Personal Information')}
      ready={next !== '' && next !== now}
      close={close}
      apply={() => people.rename(next)}
    >
      <Input
        aria-label={t('Display name')}
        placeholder={t('Display name')}
        value={name}
        maxLength={64}
        onChange={write}
      />
    </Sheet>
  );
}

export function PasswordSheet({ people, close }: { people: PeoplePort; close: () => void }) {
  const t = useTranslation();
  const [current, old] = React.useState('');
  const [next, write] = React.useState('');
  const [again, repeat] = React.useState('');
  const [hint, remind] = React.useState(people.state().me.hint ?? '');
  return (
    <Sheet
      title={t('Change Password')}
      ready={current !== '' && next !== '' && again !== ''}
      close={close}
      apply={async () => {
        if (next !== again) throw new Error('The new passwords are not the same.');
        await people.changePassword(current, next, hint);
      }}
    >
      <Input
        type="password"
        aria-label={t('Current password')}
        placeholder={t('Current password')}
        autoComplete="off"
        value={current}
        onChange={old}
      />
      <Input
        type="password"
        aria-label={t('New password')}
        placeholder={t('New password')}
        autoComplete="new-password"
        value={next}
        onChange={write}
      />
      <Input
        type="password"
        aria-label={t('Verify New Password')}
        placeholder={t('Verify New Password')}
        autoComplete="new-password"
        value={again}
        onChange={repeat}
      />
      {people.hints && (
        <Input
          aria-label={t('Password hint')}
          placeholder={t('Password hint')}
          value={hint}
          onChange={remind}
        />
      )}
    </Sheet>
  );
}
