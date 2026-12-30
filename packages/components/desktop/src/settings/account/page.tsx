/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { corners, insets, px } from '@kgx/ir';
import { Button, Pressable, Row, Section, Stack, Text } from '@kgx/ui';
import { useTranslation } from '../../locale/i18n.js';
import { UserAvatar } from '../../lock/avatar.js';
import { AvatarPickerModal } from '../../lock/picker.js';
import { usePort } from '../../view/context.js';
import { LinkRow } from '../navigation.js';
import type { PeoplePort, Person } from './people.js';
import { NameSheet, PasswordSheet } from './sheets.js';

export const PICTURE_ERROR = 'The picture was not saved.';
type Sheet = 'picture' | 'name' | 'password';

function useRole({ admin }: Person): string {
  const t = useTranslation();
  return t(admin ? 'Administrator' : 'Standard User');
}

/** The person this computer is used by, and all that belongs to the account. */
export function AccountPage({
  people,
  go,
}: {
  readonly people: PeoplePort;
  readonly go: (id: string) => void;
}): React.ReactElement {
  const t = useTranslation();
  const { me } = usePort(people);
  const role = useRole(me);
  const [sheet, show] = React.useState<Sheet>();
  const [wrong, fail] = React.useState(false);
  const close = (): void => show(undefined);
  return (
    <>
      <Stack align="center" gapPx={6} style={{ layout: { padding: insets(8, 0, 6, 0) } }}>
        <Pressable
          ariaLabel={t('chooseAvatar')}
          onActivate={() => show('picture')}
          style={{ layout: { padding: insets(0) }, corners: corners(58, 'round') }}
        >
          <UserAvatar account={me} size="preview" />
        </Pressable>
        <Text size={22} weight={700} style={{ typography: { align: 'center' } }}>
          {me.name}
        </Text>
        <Text size={13} tone="secondary">
          {`${me.id} · ${role}`}
        </Text>
        {wrong && (
          <Text role="alert" size={12} tone="critical">
            {t(PICTURE_ERROR)}
          </Text>
        )}
      </Stack>
      <Section>
        <LinkRow
          icon={['user', 'hueBlue']}
          label={t('Personal Information')}
          value={me.name}
          onActivate={() => show('name')}
        />
        <LinkRow
          icon={['lock', 'textMuted']}
          label={t('Sign-In & Security')}
          value={t('Password')}
          onActivate={() => show('password')}
        />
      </Section>
      <Section>
        <LinkRow id="Internet Accounts" onActivate={() => go('Internet Accounts')} />
        <LinkRow id="Apple Integration" onActivate={() => go('Apple Integration')} />
      </Section>
      <Section header={t('Devices')}>
        <LinkRow id="About" label={t('This Computer')} onActivate={() => go('About')} />
      </Section>
      <Section>
        <LinkRow id="Users & Groups" onActivate={() => go('Users & Groups')} />
        <LinkRow id="Biometrics" onActivate={() => go('Biometrics')} />
      </Section>
      {sheet === 'picture' && (
        <AvatarPickerModal
          user={me}
          pick={people.pickPicture}
          close={close}
          save={(next) => {
            close();
            fail(false);
            people.setPicture(next).catch(() => fail(true));
          }}
        />
      )}
      {sheet === 'name' && <NameSheet people={people} close={close} />}
      {sheet === 'password' && <PasswordSheet people={people} close={close} />}
    </>
  );
}

function PersonRow({ person }: { readonly person: Person }): React.ReactElement {
  const role = useRole(person);
  return (
    <Row gapPx={10}>
      <UserAvatar account={person} size="small" />
      <Stack gapPx={1} style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
        <Text size={13} style={{ typography: { truncate: true } }}>
          {person.name}
        </Text>
        <Text size={11} tone="secondary">
          {role}
        </Text>
      </Stack>
    </Row>
  );
}

/** Everyone who may sign in here. */
export function PeoplePage({
  people,
  go,
  alone = false,
}: {
  readonly people: PeoplePort;
  readonly go: (id: string) => void;
  /** The others are shown elsewhere, with what may be done with them. */
  readonly alone?: boolean;
}): React.ReactElement {
  const t = useTranslation();
  const { me, others: all } = usePort(people);
  const others = alone ? [] : all;
  return (
    <Section
      footer={all.length === 0 ? t('No other people have an account on this computer.') : undefined}
    >
      <Row gapPx={10}>
        <Stack style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
          <PersonRow person={me} />
        </Stack>
        <Button size="sm" onClick={() => go('Account')}>
          {t('Edit…')}
        </Button>
      </Row>
      {others.map((person) => (
        <PersonRow key={person.id} person={person} />
      ))}
    </Section>
  );
}
