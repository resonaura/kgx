/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { px } from '@kgx/ir';
import { Box, Checkbox, Input, SecureField, SegmentedControl, Stack, Text, Toggle } from '@kgx/ui';
import { useTranslation } from '../../locale/i18n.js';
import { ACCOUNT_NAME, accountName } from './name.js';
import type { Group, PeopleManager, PeopleState, Person } from './people.js';
import { Sheet } from './sheets.js';

const different = (): Error => new Error('The new passwords are not the same.');

interface Shared {
  readonly manager: PeopleManager;
  readonly close: () => void;
}

/** The password of whoever does it, where the system does not ask for it by itself. */
function Proof({
  manager,
  value,
  onChange,
}: Pick<Shared, 'manager'> & { value: string; onChange: (value: string) => void }) {
  const t = useTranslation();
  if (!manager.asks) return null;
  return (
    <Stack gapPx={4}>
      <Text size={12} tone="secondary">
        {t('Your own password, to confirm')}
      </Text>
      <SecureField aria-label={t('Current password')} value={value} onChange={onChange} />
    </Stack>
  );
}

function Role({ admin, onChange }: { admin: boolean; onChange: (admin: boolean) => void }) {
  const t = useTranslation();
  return (
    <Stack gapPx={6}>
      <SegmentedControl
        even
        aria-label={t('Kind of Account')}
        value={admin ? 'admin' : 'standard'}
        items={[
          { value: 'standard', label: t('Standard User') },
          { value: 'admin', label: t('Administrator') },
        ]}
        onChange={(value) => onChange(value === 'admin')}
      />
      <Text size={11} tone="secondary">
        {t(
          admin
            ? 'Can install programs, and change settings and people of the whole computer.'
            : 'Has files and settings of their own, and cannot change those of others.',
        )}
      </Text>
    </Stack>
  );
}

export function AddPerson({ manager, close, all }: Shared & { all: readonly Person[] }) {
  const t = useTranslation();
  const [name, rename] = React.useState('');
  const [typed, type] = React.useState<string>();
  const [password, write] = React.useState('');
  const [again, repeat] = React.useState('');
  const [admin, promote] = React.useState(false);
  const [proof, prove] = React.useState('');
  const taken = all.map(({ id }) => id);
  const id = typed ?? accountName(name, taken);
  const clash = taken.includes(id);
  return (
    <Sheet
      title={t('New User')}
      action={t('Add')}
      ready={
        name.trim() !== '' &&
        ACCOUNT_NAME.test(id) &&
        !clash &&
        password !== '' &&
        again !== '' &&
        (!manager.asks || proof !== '')
      }
      close={close}
      apply={async () => {
        if (password !== again) throw different();
        await manager.add({ id, name: name.trim(), password, admin }, proof);
      }}
    >
      <Role admin={admin} onChange={promote} />
      <Input
        autoFocus
        fullWidth
        aria-label={t('Full Name')}
        placeholder={t('Full Name')}
        value={name}
        maxLength={64}
        onChange={rename}
      />
      <Input
        fullWidth
        aria-label={t('userName')}
        placeholder={t('userName')}
        value={id}
        maxLength={31}
        autoCapitalize="none"
        spellCheck={false}
        onChange={(next) => type(next.toLowerCase())}
      />
      <Text size={11} tone={clash ? 'critical' : 'secondary'}>
        {t(
          clash
            ? 'This name is already taken.'
            : 'The folder of the person is named so. It cannot be changed later.',
        )}
      </Text>
      <SecureField
        autoComplete="new-password"
        aria-label={t('New password')}
        placeholder={t('New password')}
        value={password}
        onChange={write}
      />
      <SecureField
        autoComplete="new-password"
        aria-label={t('Verify New Password')}
        placeholder={t('Verify New Password')}
        value={again}
        onChange={repeat}
      />
      <Proof manager={manager} value={proof} onChange={prove} />
    </Sheet>
  );
}

export function EditPerson({
  manager,
  close,
  person,
  last,
}: Shared & { person: Person; /** There is no other administrator. */ last: boolean }) {
  const t = useTranslation();
  const [name, rename] = React.useState(person.name);
  const [admin, promote] = React.useState(person.admin === true);
  const [password, write] = React.useState('');
  const [again, repeat] = React.useState('');
  const [proof, prove] = React.useState('');
  const next = name.trim();
  const change = {
    ...(next !== person.name ? { name: next } : {}),
    ...(admin !== (person.admin === true) ? { admin } : {}),
    ...(password !== '' ? { password } : {}),
  };
  return (
    <Sheet
      title={person.name}
      ready={next !== '' && Object.keys(change).length > 0 && (!manager.asks || proof !== '')}
      close={close}
      apply={async () => {
        if (password !== again) throw different();
        await manager.change(person.id, change, proof);
      }}
    >
      <Input
        fullWidth
        aria-label={t('Full Name')}
        placeholder={t('Full Name')}
        value={name}
        maxLength={64}
        onChange={rename}
      />
      {last ? (
        <Text size={12} tone="secondary">
          {t('The computer needs one administrator at least.')}
        </Text>
      ) : (
        <Role admin={admin} onChange={promote} />
      )}
      <Stack gapPx={6}>
        <Text size={12} weight={600}>
          {t('Reset Password')}
        </Text>
        <SecureField
          autoComplete="new-password"
          aria-label={t('New password')}
          placeholder={t('New password')}
          value={password}
          onChange={write}
        />
        {password !== '' && (
          <SecureField
            autoComplete="new-password"
            aria-label={t('Verify New Password')}
            placeholder={t('Verify New Password')}
            value={again}
            onChange={repeat}
          />
        )}
      </Stack>
      <Proof manager={manager} value={proof} onChange={prove} />
    </Sheet>
  );
}

export function RemovePerson({ manager, close, person }: Shared & { person: Person }) {
  const t = useTranslation();
  const [keep, hold] = React.useState(true);
  const [proof, prove] = React.useState('');
  return (
    <Sheet
      danger
      title={t('Remove {name}?', { name: person.name })}
      action={t('Remove')}
      ready={!manager.asks || proof !== ''}
      close={close}
      apply={() => manager.remove(person.id, keep, proof)}
    >
      {manager.asks ? (
        <Text size={12} tone="secondary">
          {t('The person will not be able to sign in any more.')}
        </Text>
      ) : (
        <>
          <Checkbox checked={keep} onChange={hold} label={t('Keep the files of this person')} />
          <Text size={12} tone={keep ? 'secondary' : 'critical'}>
            {t(
              keep
                ? 'The person will not be able to sign in any more.'
                : 'Everything in the folder of this person will be deleted for good.',
            )}
          </Text>
        </>
      )}
      <Proof manager={manager} value={proof} onChange={prove} />
    </Sheet>
  );
}

/** Goes on as another person, or lets the first one in without a password. */
export function ProofSheet({
  title,
  action,
  close,
  apply,
}: {
  readonly title: string;
  readonly action: string;
  readonly close: () => void;
  readonly apply: (password: string) => Promise<void>;
}) {
  const t = useTranslation();
  const [password, write] = React.useState('');
  return (
    <Sheet
      title={title}
      action={action}
      ready={password !== ''}
      close={close}
      apply={() => apply(password)}
    >
      <SecureField autoFocus aria-label={t('Password')} value={password} onChange={write} />
    </Sheet>
  );
}

type Groups = NonNullable<PeopleManager['groups']>;

/** A new group, or who is in one. */
export function GroupSheet({
  groups,
  group,
  people: { me, others },
  close,
}: {
  readonly groups: Groups;
  readonly group: Group | undefined;
  readonly people: PeopleState;
  readonly close: () => void;
}) {
  const t = useTranslation();
  const [id, name] = React.useState('');
  const [inside, choose] = React.useState<readonly string[]>(group?.members ?? []);
  const same =
    group !== undefined && [...inside].toSorted().join() === [...group.members].toSorted().join();
  return (
    <Sheet
      title={group?.id ?? t('New Group')}
      ready={group ? !same : ACCOUNT_NAME.test(id)}
      close={close}
      apply={async () => {
        if (group) return groups.setMembers(group.id, inside);
        await groups.add(id);
        if (inside.length > 0) await groups.setMembers(id, inside);
      }}
    >
      {!group && (
        <Input
          autoFocus
          fullWidth
          aria-label={t('Name of the group')}
          placeholder={t('Name of the group')}
          value={id}
          maxLength={31}
          autoCapitalize="none"
          spellCheck={false}
          onChange={(next) => name(next.toLowerCase())}
        />
      )}
      <Stack gapPx={2}>
        {[me, ...others].map((person) => (
          <Box key={person.id} style={{ layout: { padding: { top: px(4), bottom: px(4) } } }}>
            <Toggle
              label={person.name}
              isOn={inside.includes(person.id)}
              onIsOnChange={(on) =>
                choose((all) =>
                  on ? [...all, person.id] : all.filter((other) => other !== person.id),
                )
              }
            />
          </Box>
        ))}
      </Stack>
    </Sheet>
  );
}
