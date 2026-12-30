/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { corners, insets, px } from '@kgx/ir';
import { Button, Picker, Pressable, Row, Section, Stack, Text } from '@kgx/ui';
import type { Port } from '../../core/ports.js';
import { useLocalize, useTranslation } from '../../locale/i18n.js';
import { UserAvatar } from '../../lock/avatar.js';
import { AvatarPickerModal } from '../../lock/picker.js';
import { usePort } from '../../view/context.js';
import { LinkRow } from '../navigation.js';
import { AddPerson, EditPerson, GroupSheet, ProofSheet, RemovePerson } from './manage.js';
import type { Group, PeoplePort, Person } from './people.js';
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

function PersonRow({
  person,
  children,
}: {
  readonly person: Person;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const role = useRole(person);
  return (
    <Row gapPx={10} align="center">
      <UserAvatar account={person} size="small" />
      <Stack gapPx={1} style={{ layout: { flexGrow: 1, width: px(0) } }}>
        <Text size={13} style={{ typography: { truncate: true } }}>
          {person.name}
        </Text>
        <Text size={11} tone="secondary" style={{ typography: { truncate: true } }}>
          {`${role} · ${person.id}`}
        </Text>
      </Stack>
      {children}
    </Row>
  );
}

type Doing =
  | { readonly kind: 'add' | 'group' | 'automatic' }
  | { readonly kind: 'edit' | 'remove' | 'switch'; readonly person: Person }
  | { readonly kind: 'members'; readonly group: Group };

/** Everyone who may sign in here, and what may be done with them. */
export function PeoplePage({
  people,
  go,
}: {
  readonly people: PeoplePort;
  readonly go: (id: string) => void;
}): React.ReactElement {
  const t = useTranslation();
  const state = usePort(people);
  const { me, others, groups = [] } = state;
  const { manager } = people;
  const [doing, act] = React.useState<Doing>();
  const [wrong, say] = React.useState('');
  const localize = useLocalize();
  const close = (): void => act(undefined);
  // A page asks here for the password of whoever does it, who has to be one that may.
  const may = manager !== undefined && (!manager.asks || me.admin === true);
  const admins = [me, ...others].filter(({ admin }) => admin).length;
  return (
    <>
      <Section
        footer={
          others.length === 0 ? t('No other people have an account on this computer.') : undefined
        }
      >
        <PersonRow person={me}>
          <Button size="sm" onClick={() => go('Account')}>
            {t('Edit…')}
          </Button>
        </PersonRow>
        {others.map((person) => (
          <PersonRow key={person.id} person={person}>
            {manager?.switchTo && (
              <Button size="sm" onClick={() => act({ kind: 'switch', person })}>
                {t('switchLogin')}
              </Button>
            )}
            {may && (
              <>
                <Button size="sm" onClick={() => act({ kind: 'edit', person })}>
                  {t('Edit…')}
                </Button>
                <Button
                  size="sm"
                  aria-label={t('Remove {name}?', { name: person.name })}
                  onClick={() => act({ kind: 'remove', person })}
                >
                  {t('Remove…')}
                </Button>
              </>
            )}
          </PersonRow>
        ))}
        {may && (
          <Row justify="end">
            <Button size="sm" onClick={() => act({ kind: 'add' })}>
              {t('userAdded')}
            </Button>
          </Row>
        )}
      </Section>
      {may && manager?.automatic && (
        <Automatic port={manager.automatic} name={me.name} ask={() => act({ kind: 'automatic' })} />
      )}
      {may && manager?.groups && (
        <Section
          header={t('Groups')}
          footer={t('People of one group can share files that others do not see.')}
        >
          {groups.map((group) => (
            <Row key={group.id} gapPx={8} align="center">
              <Stack gapPx={1} style={{ layout: { flexGrow: 1, width: px(0) } }}>
                <Text size={13}>{group.id}</Text>
                <Text size={11} tone="secondary" style={{ typography: { truncate: true } }}>
                  {group.members.length > 0 ? group.members.join(', ') : t('Nobody')}
                </Text>
              </Stack>
              <Button size="sm" onClick={() => act({ kind: 'members', group })}>
                {t('Edit…')}
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  say('');
                  manager.groups
                    ?.remove(group.id)
                    .catch((error: unknown) =>
                      say(error instanceof Error ? error.message : String(error)),
                    );
                }}
              >
                {t('Remove')}
              </Button>
            </Row>
          ))}
          <Row justify="between" align="center" gapPx={8}>
            <Text role="alert" size={12} tone="critical">
              {wrong === '' ? '' : localize(wrong)}
            </Text>
            <Button size="sm" onClick={() => act({ kind: 'group' })}>
              {t('Add Group…')}
            </Button>
          </Row>
        </Section>
      )}
      {manager && doing?.kind === 'add' && (
        <AddPerson manager={manager} close={close} all={[me, ...others]} />
      )}
      {manager && doing?.kind === 'edit' && (
        <EditPerson
          manager={manager}
          close={close}
          person={doing.person}
          last={doing.person.admin === true && admins < 2}
        />
      )}
      {manager && doing?.kind === 'remove' && (
        <RemovePerson manager={manager} close={close} person={doing.person} />
      )}
      {doing?.kind === 'switch' && (
        <ProofSheet
          title={doing.person.name}
          action={t('Continue')}
          close={close}
          apply={async (password) => manager?.switchTo?.(doing.person.id, password)}
        />
      )}
      {doing?.kind === 'automatic' && (
        <ProofSheet
          title={t('autoLogin')}
          action={t('Continue')}
          close={close}
          apply={async (password) => manager?.automatic?.set(!manager.automatic.state(), password)}
        />
      )}
      {manager?.groups && (doing?.kind === 'group' || doing?.kind === 'members') && (
        <GroupSheet
          groups={manager.groups}
          group={doing.kind === 'members' ? doing.group : undefined}
          people={state}
          close={close}
        />
      )}
    </>
  );
}

function Automatic({
  port,
  name,
  ask,
}: {
  readonly port: Port<boolean>;
  readonly name: string;
  readonly ask: () => void;
}): React.ReactElement {
  const t = useTranslation();
  const on = usePort(port);
  return (
    <Section>
      <Picker
        label={t('autoLogin')}
        selection={on ? 'owner' : 'off'}
        options={[
          { value: 'off', label: t('Off') },
          { value: 'owner', label: name },
        ]}
        onSelectionChange={(value) => {
          if ((value === 'owner') !== on) ask();
        }}
      />
    </Section>
  );
}
