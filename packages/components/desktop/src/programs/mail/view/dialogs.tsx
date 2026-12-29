/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { Input, Text } from '@kgx/ui';
import { useLocalize, useTranslation } from '../../../locale/i18n.js';
import { Ask } from '../../ask.js';
import { newId } from '../../notes/text/types.js';
import type { Rule, SmartMailbox } from '../library/types.js';
import type { MailSession } from '../session.js';
import { AskWhen } from './asks.js';
import { useLook, useMail } from './parts.js';
import { Conditions, Deeds, isWhole, isWholeDeed, NEW_CONDITION, NEW_DEED } from './rules.js';

interface EditorProps {
  readonly session: MailSession;
  readonly within: number;
  readonly onClose: () => void;
}

function SmartEditor({
  session,
  mailbox,
  within,
  onClose,
}: EditorProps & { readonly mailbox: SmartMailbox | null }) {
  const t = useTranslation();
  const localize = useLocalize();
  const [name, setName] = React.useState(mailbox ? localize(mailbox.name) : '');
  const [all, setAll] = React.useState(mailbox?.all ?? true);
  const [when, setWhen] = React.useState(mailbox?.when ?? [NEW_CONDITION]);
  const whole = name.trim() !== '' && when.every(isWhole);
  return (
    <Ask
      title={t(mailbox ? 'Edit Smart Mailbox' : 'New Smart Mailbox')}
      confirm={mailbox ? 'Save' : 'Create'}
      width={620}
      within={within}
      disabled={!whole}
      onConfirm={() => {
        // A name that was not touched stays one that every language says its own way.
        const kept = mailbox && localize(mailbox.name) === name.trim() ? mailbox.name : name.trim();
        session.office.smart({ id: mailbox?.id ?? newId(), name: kept, all, when });
      }}
      onClose={onClose}
    >
      <Input
        autoFocus
        fullWidth
        aria-label={t('Smart Mailbox Name')}
        placeholder={t('Smart Mailbox Name')}
        value={name}
        onChange={setName}
      />
      <Conditions session={session} all={all} when={when} onAll={setAll} onChange={setWhen} />
    </Ask>
  );
}

function RuleEditor({
  session,
  rule,
  within,
  onClose,
}: EditorProps & { readonly rule: Rule | null }) {
  const t = useTranslation();
  const localize = useLocalize();
  const [name, setName] = React.useState(rule ? localize(rule.name) : '');
  const [all, setAll] = React.useState(rule?.all ?? true);
  const [when, setWhen] = React.useState(rule?.when ?? [NEW_CONDITION]);
  const [deeds, setDeeds] = React.useState(rule?.deeds ?? [NEW_DEED]);
  const whole = name.trim() !== '' && when.every(isWhole) && deeds.every(isWholeDeed);
  return (
    <Ask
      title={t(rule ? 'Edit Rule' : 'New Rule')}
      confirm={rule ? 'Save' : 'Create'}
      width={620}
      within={within}
      disabled={!whole}
      onConfirm={() => {
        const kept = rule && localize(rule.name) === name.trim() ? rule.name : name.trim();
        session.office.rule({
          id: rule?.id ?? newId(),
          name: kept,
          on: rule?.on ?? true,
          all,
          when,
          deeds,
        });
      }}
      onClose={onClose}
    >
      <Input
        autoFocus
        fullWidth
        aria-label={t('Description')}
        placeholder={t('Description')}
        value={name}
        onChange={setName}
      />
      <Conditions session={session} all={all} when={when} onAll={setAll} onChange={setWhen} />
      <Text size={13} weight={600}>
        {t('Perform the following actions:')}
      </Text>
      <Deeds session={session} deeds={deeds} onChange={setDeeds} />
    </Ask>
  );
}

export function NameAsk({
  title,
  label,
  first,
  onDone,
  onClose,
}: {
  readonly title: string;
  readonly label: string;
  readonly first: string;
  readonly onDone: (name: string) => void;
  readonly onClose: () => void;
}): React.ReactElement {
  const [name, setName] = React.useState(first);
  const done = (): void => {
    if (name.trim() !== '') onDone(name.trim());
  };
  return (
    <Ask
      title={title}
      confirm={first === '' ? 'Create' : 'Save'}
      disabled={name.trim() === ''}
      onConfirm={done}
      onClose={onClose}
    >
      <Input
        autoFocus
        fullWidth
        aria-label={label}
        placeholder={label}
        value={name}
        onChange={setName}
        onSubmit={done}
      />
    </Ask>
  );
}

/** What the program asks at the moment. */
export function MailDialogs({
  session,
  height,
}: {
  readonly session: MailSession;
  readonly height: number;
}): React.ReactElement | null {
  const t = useTranslation();
  const localize = useLocalize();
  const { dialog } = useLook(session);
  const { accounts, mailboxes, messages, smart } = useMail(session);
  const onClose = (): void => session.set({ dialog: null });
  const done = (act: () => void) => () => {
    onClose();
    act();
  };
  const remove = (title: string, description: string, confirm: string, act: () => void) => (
    <Ask
      destructive
      title={title}
      description={description}
      confirm={confirm}
      onConfirm={done(act)}
      onClose={onClose}
    />
  );
  switch (dialog?.kind) {
    case undefined:
      return null;
    case 'smart':
      return (
        <SmartEditor session={session} mailbox={dialog.mailbox} within={height} onClose={onClose} />
      );
    case 'rule':
      return <RuleEditor session={session} rule={dialog.rule} within={height} onClose={onClose} />;
    case 'folder': {
      const { mailbox, account } = dialog;
      const box = mailboxes.find(({ id }) => id === mailbox);
      return (
        <NameAsk
          title={t(box ? 'Rename Mailbox' : 'New Mailbox')}
          label={t('Mailbox Name')}
          first={box ? localize(box.name) : ''}
          onDone={(name) => session.office.folder(mailbox, account, name)}
          onClose={onClose}
        />
      );
    }
    case 'remove-folder': {
      const { mailbox } = dialog;
      const name = localize(mailboxes.find(({ id }) => id === mailbox)?.name ?? '');
      return remove(
        t('Delete the mailbox “{name}”?', { name }),
        t('Its messages will be moved to the Trash.'),
        'Delete',
        () => session.office.removeFolder(mailbox),
      );
    }
    case 'remove-smart': {
      const { mailbox } = dialog;
      const name = localize(smart.find(({ id }) => id === mailbox)?.name ?? '');
      return remove(
        t('Delete the smart mailbox “{name}”?', { name }),
        t('The messages in it stay where they are.'),
        'Delete',
        () => session.office.removeSmart(mailbox),
      );
    }
    case 'remove-account': {
      const { account } = dialog;
      const name = localize(accounts.find(({ id }) => id === account)?.name ?? '');
      return remove(
        t('Remove the account “{name}”?', { name }),
        t('Its messages and drafts will be removed from this computer.'),
        'Remove',
        () => void session.office.removeAccount(account),
      );
    }
    case 'empty': {
      const { role } = dialog;
      return remove(
        t(role === 'trash' ? 'Erase all messages in the Trash?' : 'Erase all junk mail?'),
        t('You cannot undo this action.'),
        'Erase',
        () => session.office.empty(role),
      );
    }
    case 'remove': {
      const { ids } = dialog;
      return remove(
        t('Delete these messages for good? ({count})', { count: ids.length }),
        t('You cannot undo this action.'),
        'Delete',
        () => session.forget(ids),
      );
    }
    case 'remind': {
      const { ids } = dialog;
      return (
        <AskWhen
          session={session}
          title={t('Remind Me')}
          first={messages.find(({ id }) => ids.includes(id))?.remind ?? null}
          confirm="Schedule"
          onDone={(at) => done(() => session.remind(ids, at))()}
          onClose={onClose}
        />
      );
    }
    case 'when': {
      const { id } = dialog;
      return (
        <AskWhen
          session={session}
          title={t('Send Later')}
          first={messages.find((one) => one.id === id)?.due ?? null}
          confirm="Schedule"
          onDone={(at) => done(() => session.post.schedule(id, at))()}
          onClose={onClose}
        />
      );
    }
    case 'leave': {
      const message = session.message(dialog.message);
      if (!message) return null;
      return (
        <Ask
          title={t('Unsubscribe from “{name}”?', {
            name: message.from.name || message.from.address,
          })}
          description={t(
            message.leave?.startsWith('mailto:')
              ? 'A message that asks for it is made for you to send.'
              : 'The page of the sender opens in the browser.',
          )}
          confirm="Unsubscribe"
          onConfirm={done(() => void session.desk.leave(message))}
          onClose={onClose}
        />
      );
    }
  }
}
