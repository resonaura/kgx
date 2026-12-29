/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useTranslation, useLocalize } from '../locale/i18n.js';
import * as React from 'react';
import { px } from '@kgx/ir';
import { Button, Input, LabeledContent, Section, SecureField, Text, Toggle } from '@kgx/ui';
import type { SearchWishes } from '../core/wishes.js';
import type { Secret } from './host.js';
import type { PageProps } from './settings.js';

const WIDE = { layout: { width: px(230) } } as const;

/** Keeps what is typed until the field is left or Enter is pressed: half an address is none. */
function Line({
  label,
  value,
  placeholder,
  onDone,
}: {
  readonly label: string;
  readonly value: string;
  readonly placeholder: string;
  readonly onDone: (value: string) => void;
}) {
  const localize = useLocalize();
  const [typed, setTyped] = React.useState<string | null>(null);
  const done = (): void => {
    if (typed !== null && typed.trim() !== value) onDone(typed.trim());
    setTyped(null);
  };
  return (
    <LabeledContent label={localize(label)}>
      <Input
        aria-label={localize(label)}
        value={typed ?? value}
        placeholder={localize(placeholder)}
        onChange={setTyped}
        onBlur={done}
        onSubmit={done}
        style={WIDE}
      />
    </LabeledContent>
  );
}

function Key({ keepKey }: { readonly keepKey: Secret['set'] }) {
  const localize = useLocalize();
  const t = useTranslation();

  const [typed, setTyped] = React.useState('');
  const [state, setState] = React.useState('');
  const keep = (key: string | null): void => {
    keepKey(key).then(
      () => {
        setTyped('');
        setState(key === null ? t('There is no key.') : t('The key is kept.'));
      },
      (error: unknown) => setState(error instanceof Error ? error.message : String(error)),
    );
  };
  return (
    <>
      <LabeledContent label={t('Key')}>
        <SecureField
          aria-label={t('Key')}
          placeholder={t('Only where the server wants one')}
          autoComplete="off"
          value={typed}
          onChange={setTyped}
          onSubmit={() => typed !== '' && keep(typed)}
          style={WIDE}
        />
      </LabeledContent>
      <LabeledContent label={<Text tone="secondary">{localize(state)}</Text>}>
        <Button size="sm" isDisabled={typed === ''} onPress={() => keep(typed)}>
          {t('Keep')}
        </Button>
        <Button size="sm" onPress={() => keep(null)}>
          {t('Forget')}
        </Button>
      </LabeledContent>
    </>
  );
}

export function SearchPage({
  state,
  change,
  keepKey,
}: PageProps & { readonly keepKey: Secret['set'] | undefined }): React.ReactElement {
  const t = useTranslation();

  const { search } = state.wishes;
  const set = (next: Partial<SearchWishes>): void =>
    change({ wishes: { search: { ...search, ...next } } });
  return (
    <>
      <Section
        header={t('Files')}
        footer={t(
          'Paths, or names that a folder may have anywhere, with commas between them. What is hidden is never looked into.',
        )}
      >
        <Line
          label={t('Leave out')}
          value={search.without.join(', ')}
          placeholder={t('Archive, /home/me/Private')}
          onDone={(text) =>
            set({
              without: text
                .split(',')
                .map((one) => one.trim().replace(/(?<=.)\/+$/, ''))
                .filter(Boolean),
            })
          }
        />
      </Section>
      <Section
        footer={t(
          'All rates are fetched once a day from exchangerate-api.com. What you look for is not sent.',
        )}
      >
        <Toggle
          label={t('Convert currencies')}
          isOn={search.rates}
          onIsOnChange={(rates) => set({ rates })}
        />
      </Section>
      <Section
        header={t('Assistant')}
        footer={t(
          'A server that speaks as those of OpenAI do, on this computer or elsewhere. It gets a question only when you press Enter on it. Locked notes are never sent.',
        )}
      >
        <Line
          label={t('Address')}
          value={search.address}
          placeholder="http://localhost:11434/v1"
          onDone={(address) => {
            set({ address });
            // A key is for one server, and another one does not get it.
            void keepKey?.(null).catch(() => undefined);
          }}
        />
        <Line
          label={t('Model')}
          value={search.model}
          placeholder={t('The name that the server knows')}
          onDone={(model) => set({ model })}
        />
        {keepKey && <Key keepKey={keepKey} />}
        <Toggle
          label={t('Send notes that may help to this address')}
          isDisabled={search.address === ''}
          isOn={search.address !== '' && search.notesTo === search.address}
          onIsOnChange={(yes) => set({ notesTo: yes ? search.address : '' })}
        />
      </Section>
    </>
  );
}
