/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { insets, px } from '@kgx/ir';
import { Button, Row, Section, Stack, Text, Toggle } from '@kgx/ui';
import { useLocalize, useTranslation, type Message } from '../../../../locale/i18n.js';
import { UNDO_SENDS, type MailPreferences } from '../../library/types.js';
import type { MailSession } from '../../session.js';
import { Pick, SignButton, useMail } from '../parts.js';
import { CROSS } from '../search.js';

interface PageProps {
  readonly session: MailSession;
}
type Switch = {
  [Key in keyof MailPreferences]: MailPreferences[Key] extends boolean ? Key : never;
}[keyof MailPreferences];

function Switches({
  session,
  all,
}: PageProps & { readonly all: readonly (readonly [Switch, Message, Message?])[] }) {
  const t = useTranslation();
  const { preferences } = useMail(session);
  return all.map(([key, label, about]) => (
    <Toggle
      key={key}
      label={t(label)}
      {...(about ? { description: t(about) } : {})}
      isOn={preferences[key]}
      onIsOnChange={(on) => session.prefer({ [key]: on })}
    />
  ));
}

const EVERY = [0, 1, 5, 15, 30, 60] as const;
export function GeneralPage({ session }: PageProps): React.ReactElement {
  const t = useTranslation();
  const { preferences } = useMail(session);
  const { every, undo, followUp } = preferences;
  return (
    <Stack gapPx={12}>
      <Pick<string>
        label={t('Check for new messages')}
        selection={every === null ? 'never' : String(every)}
        options={[
          ...EVERY.map((minutes) => ({
            value: String(minutes),
            label:
              minutes === 0 ? t('Automatically') : t('Every {count} minutes', { count: minutes }),
          })),
          { value: 'never', label: t('Manually') },
        ]}
        onSelectionChange={(next) =>
          session.prefer({ every: next === 'never' ? null : Number(next) })
        }
      />
      <Pick<string>
        label={t('Undo send delay')}
        selection={String(undo)}
        options={UNDO_SENDS.map((seconds) => ({
          value: String(seconds),
          label: seconds === 0 ? t('Off') : t('{count} seconds', { count: seconds }),
        }))}
        onSelectionChange={(next) =>
          session.prefer({ undo: UNDO_SENDS.find((one) => String(one) === next) ?? 10 })
        }
      />
      <Pick<string>
        label={t('Follow Up suggestions')}
        selection={String(followUp)}
        options={[0, 1, 2, 3, 5, 7, 14].map((days) => ({
          value: String(days),
          label: days === 0 ? t('Off') : t('After {count} days without an answer', { count: days }),
        }))}
        onSelectionChange={(next) => session.prefer({ followUp: Number(next) })}
      />
      <Switches session={session} all={[['sounds', 'Play sounds for new and sent mail']]} />
    </Stack>
  );
}

export function JunkPage({ session }: PageProps): React.ReactElement {
  const t = useTranslation();
  const { preferences, blocked } = useMail(session);
  return (
    <Stack gapPx={12}>
      <Switches
        session={session}
        all={[
          [
            'junk',
            'Enable junk mail filtering',
            'It learns from what you mark, and only on this computer.',
          ],
        ]}
      />
      {preferences.junk && (
        <Switches
          session={session}
          all={[
            ['junkMoves', 'Move junk mail to the Junk mailbox'],
            ['trustKnown', 'Trust people that you have written to'],
          ]}
        />
      )}
      <Row justify="end">
        <Button
          size="sm"
          onClick={() => session.store.set((library) => ({ ...library, words: {} }))}
        >
          {t('Reset the Filter')}
        </Button>
      </Row>
      <Section header={t('Blocked')}>
        {blocked.length === 0 ? (
          <Text size={12.5} tone="muted">
            {t('Nobody is blocked.')}
          </Text>
        ) : (
          blocked.map((address) => (
            <Row key={address} align="center" justify="between">
              <Text size={13}>{address}</Text>
              <SignButton
                icon={CROSS}
                label={t('Remove {name}', { name: address })}
                onPress={() => session.block({ name: '', address })}
              />
            </Row>
          ))
        )}
      </Section>
    </Stack>
  );
}

const SIZES = [11, 12, 13, 14, 15, 16, 18, 20, 24] as const;
export function FontsPage({ session }: PageProps): React.ReactElement {
  const t = useTranslation();
  const { preferences } = useMail(session);
  const size = (key: 'listSize' | 'textSize', label: Message) => (
    <Pick<string>
      label={t(label)}
      selection={String(preferences[key])}
      options={SIZES.map((one) => ({ value: String(one), label: String(one) }))}
      onSelectionChange={(next) => session.prefer({ [key]: Number(next) })}
    />
  );
  return (
    <Stack gapPx={12}>
      {size('listSize', 'Message list font size')}
      {size('textSize', 'Message font size')}
      <Switches
        session={session}
        all={[
          ['monoPlain', 'Use fixed-width font for plain text messages'],
          ['quoteColors', 'Color quoted text'],
        ]}
      />
    </Stack>
  );
}

export function ViewingPage({ session }: PageProps): React.ReactElement {
  const t = useTranslation();
  const { preferences } = useMail(session);
  return (
    <Stack gapPx={12}>
      <Pick<string>
        label={t('List preview')}
        selection={String(preferences.lines)}
        options={[0, 1, 2, 3, 4, 5].map((lines) => ({
          value: String(lines),
          label: lines === 0 ? t('None') : t('Lines: {count}', { count: lines }),
        }))}
        onSelectionChange={(next) => session.prefer({ lines: Number(next) })}
      />
      <Switches
        session={session}
        all={[
          ['pictures', 'Show contact photos in the message list'],
          ['threads', 'Organise by Conversation'],
          ['newestOnTop', 'Show most recent message at the top'],
          ['categories', 'Show Categories'],
        ]}
      />
      <Section header={t('Privacy')}>
        <Switches
          session={session}
          all={[
            [
              'protect',
              'Protect Mail Activity',
              'Senders do not learn your address on the network, nor whether you opened their message.',
            ],
            ['remote', 'Load remote content in messages'],
          ]}
        />
      </Section>
    </Stack>
  );
}

export function ComposingPage({ session }: PageProps): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const { preferences, accounts } = useMail(session);
  return (
    <Stack gapPx={12}>
      <Pick<'rich' | 'plain'>
        label={t('Message format')}
        selection={preferences.plain ? 'plain' : 'rich'}
        options={[
          { value: 'rich', label: t('Rich Text') },
          { value: 'plain', label: t('Plain Text') },
        ]}
        onSelectionChange={(next) => session.prefer({ plain: next === 'plain' })}
      />
      <Pick<string>
        label={t('Send new messages from')}
        selection={preferences.account ?? 'first'}
        options={[
          { value: 'first', label: t('Automatically') },
          ...accounts.map(({ id, name }) => ({ value: id, label: localize(name) })),
        ]}
        onSelectionChange={(id) => session.prefer({ account: id === 'first' ? null : id })}
      />
      <Switches
        session={session}
        all={[
          ['quotes', 'Quote the text of the original message'],
          ['copyMe', 'Automatically Bcc myself'],
        ]}
      />
    </Stack>
  );
}

export function RulesPage({ session }: PageProps): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const { rules } = useMail(session);
  return (
    <Stack gapPx={10}>
      {rules.length === 0 && (
        <Text
          size={13}
          tone="muted"
          style={{ layout: { padding: insets(20, 0) }, typography: { align: 'center' } }}
        >
          {t('No Rules')}
        </Text>
      )}
      {rules.map((rule) => (
        <Row key={rule.id} align="center" gapPx={8}>
          <Toggle
            label={localize(rule.name)}
            style={{ layout: { flexGrow: 1, minWidth: px(0) } }}
            isOn={rule.on}
            onIsOnChange={(on) => session.office.rule({ ...rule, on })}
          />
          <Button size="sm" onClick={() => session.set({ dialog: { kind: 'rule', rule } })}>
            {t('Edit…')}
          </Button>
          <SignButton
            icon={CROSS}
            label={t('Remove {name}', { name: localize(rule.name) })}
            onPress={() => session.office.removeRule(rule.id)}
          />
        </Row>
      ))}
      <Row justify="end">
        <Button onClick={() => session.set({ dialog: { kind: 'rule', rule: null } })}>
          {t('Add Rule…')}
        </Button>
      </Row>
    </Stack>
  );
}
