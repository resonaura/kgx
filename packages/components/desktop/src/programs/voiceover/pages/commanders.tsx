/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { LabeledContent, Picker, Section, Text, TextInput } from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import { COMMANDS, keyLabel } from '../../../voiceover/commands.js';
import type { CommandKey } from '../../../voiceover/settings.js';
import { newId } from '../session.js';
import { Flag, type PageProps } from './parts.js';
import { Cell, Line, Rows } from './rows.js';

export function CommandersPage(props: PageProps): React.ReactElement {
  const t = useTranslation();
  const { session, settings } = props;
  const { keys, commander } = settings;
  const change = (id: string, change: Partial<CommandKey>): void =>
    session.change({ keys: keys.map((one) => (one.id === id ? { ...one, ...change } : one)) });
  const does = [
    ...COMMANDS.map(({ id, label }) => ({ value: id as string, label: t(label) })),
    ...session.host
      .apps()
      .map(({ id, name }) => ({ value: `app:${id}`, label: t('Open {name}', { name }) })),
  ];
  const twice = (key: string): boolean =>
    key !== '' && keys.filter((one) => one.key === key).length > 1;
  return (
    <>
      <Section
        header={t('Trackpad')}
        footer={t(
          'A flick to the side goes to the next item, one up or down through the headings. A tap says what is there, and two taps press it.',
        )}
      >
        <Flag {...props} name="trackpad" label="Enable Trackpad Commander" />
      </Section>
      <Section
        header={t('Quick Nav')}
        footer={t(
          'The arrow keys alone move the cursor, and Return presses. In a text they write as always.',
        )}
      >
        <Flag {...props} name="quick" label="Enable Quick Nav" />
      </Section>
      <Section
        header={t('Keyboard Commander')}
        footer={
          keys.some(({ key }) => twice(key))
            ? t('One key is used twice. The lower one counts.')
            : t('These keys work with the Option key.')
        }
      >
        <Flag {...props} name="commander" label="Enable Keyboard Commander" />
        <Rows
          none={keys.length === 0}
          empty={t('No Custom Keys')}
          add={t('Add Key')}
          onAdd={() => session.change({ keys: [...keys, { id: newId(), key: '', does: 'read' }] })}
        >
          {keys.map((one) => (
            <Line
              key={one.id}
              label={t('Remove Key')}
              onRemove={() => session.change({ keys: keys.filter(({ id }) => id !== one.id) })}
            >
              <Text size={13} tone={commander ? 'primary' : 'muted'}>
                ⌥
              </Text>
              <Cell width={52}>
                <TextInput
                  aria-label={t('Letter key')}
                  value={one.key.toUpperCase()}
                  disabled={!commander}
                  onChange={(text) => change(one.id, { key: text.trim().slice(-1).toLowerCase() })}
                />
              </Cell>
              <Cell>
                <Picker<string>
                  aria-label={t('Command')}
                  selection={one.does}
                  disabled={!commander}
                  options={does}
                  onSelectionChange={(next) => change(one.id, { does: next })}
                />
              </Cell>
            </Line>
          ))}
        </Rows>
      </Section>
      <Section header={t('VoiceOver keys')}>
        {COMMANDS.map(({ id, label, keys: [first] }) => (
          <LabeledContent key={id} label={t(label)}>
            <Text size={13} tone="secondary">
              {first === undefined ? '' : keyLabel(first, t('Space bar'))}
            </Text>
          </LabeledContent>
        ))}
      </Section>
    </>
  );
}
