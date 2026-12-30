/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { Button, LabeledContent, Picker, Section, TextInput, Toggle, useUiLanguage } from '@kgx/ui';
import { createValue } from '../../../core/value.js';
import type { SpeechState, Voice } from '../../../core/speech/port.js';
import { useTranslation } from '../../../locale/i18n.js';
import type { Pronunciation } from '../../../voiceover/settings.js';
import { newId, type UtilitySession } from '../session.js';
import { Amount, Flag, percent, type PageProps } from './parts.js';
import { Cell, Line, Rows } from './rows.js';

const SILENT = createValue<SpeechState>({ voices: [], speaking: false });
export const SYSTEM_VOICE = '';
export const ALL_APPS = '';

export function useVoices(session: UtilitySession): SpeechState {
  const port = session.host.speech ?? SILENT;
  return React.useSyncExternalStore(port.subscribe, port.state, port.state);
}

/** The voices to choose from: those of the person's language first, each with its own language. */
export function useVoiceOptions(session: UtilitySession, chosen: string | null) {
  const t = useTranslation();
  const { locale = 'en' } = useUiLanguage();
  const { voices } = useVoices(session);
  return React.useMemo(() => {
    const names = new Intl.DisplayNames([locale], { type: 'language' });
    const tongue = locale.split('-')[0];
    const own = (one: Voice): number => (one.language.split('-')[0] === tongue ? 0 : 1);
    const told = [...voices]
      .sort(
        (a, b) =>
          own(a) - own(b) || a.language.localeCompare(b.language) || a.name.localeCompare(b.name),
      )
      .map((one) => {
        let language = one.language;
        try {
          language = names.of(one.language) ?? language;
        } catch {
          // A voice may name its language in a way of its own; that is told as it is.
        }
        return { value: one.id, label: `${one.name} — ${language}` };
      });
    const gone = chosen !== null && !voices.some(({ id }) => id === chosen);
    return [
      { value: SYSTEM_VOICE, label: t('System voice for the language') },
      ...(gone ? [{ value: chosen, label: t('A voice that is not here') }] : []),
      ...told,
    ];
  }, [voices, locale, t, chosen]);
}

export function SpeechPage(props: PageProps): React.ReactElement {
  const t = useTranslation();
  const { locale = 'en' } = useUiLanguage();
  const { session, settings } = props;
  const { intones, voices, speaking } = useVoices(session);
  const options = useVoiceOptions(session, settings.voice);
  return (
    <>
      <Section
        header={t('Voice')}
        {...(voices.length === 0
          ? {
              footer: t(
                'This computer has no voices. VoiceOver shows its words in the Caption Panel.',
              ),
            }
          : {})}
      >
        <Picker<string>
          label={t('Voice')}
          selection={settings.voice ?? SYSTEM_VOICE}
          options={options}
          onSelectionChange={(voice) =>
            session.change({ voice: voice === SYSTEM_VOICE ? null : voice })
          }
        />
        <Amount {...props} name="rate" label="Rate" show={percent} />
        <Amount {...props} name="pitch" label="Pitch" show={percent} />
        <Amount {...props} name="volume" label="Volume" show={percent} />
        <Amount
          {...props}
          name="intonation"
          label="Intonation"
          show={percent}
          disabled={intones !== true}
        />
        <LabeledContent label={t('Try this voice')}>
          <Button
            disabled={voices.length === 0}
            onPress={() =>
              speaking
                ? session.host.speech?.stop()
                : session.sample(t('This is how VoiceOver speaks.'), locale)
            }
          >
            {t(speaking ? 'Stop' : 'Listen')}
          </Button>
        </LabeledContent>
        <Flag {...props} name="muted" label="Mute Speech" />
      </Section>
      <Pronunciations {...props} />
    </>
  );
}

function Pronunciations({ session, settings }: PageProps): React.ReactElement {
  const t = useTranslation();
  const { pronunciations: all } = settings;
  const apps = session.host.apps();
  const change = (id: string, change: Partial<Pronunciation>): void =>
    session.change({
      pronunciations: all.map((one) => (one.id === id ? { ...one, ...change } : one)),
    });
  return (
    <Section
      header={t('Pronunciations')}
      footer={t('What stands on the left is spoken as what stands beside it.')}
    >
      <Rows
        none={all.length === 0}
        empty={t('No Pronunciations')}
        add={t('Add Pronunciation')}
        onAdd={() =>
          session.change({
            pronunciations: [...all, { id: newId(), text: '', say: '', app: null, exact: false }],
          })
        }
      >
        {all.map((one) => (
          <Line
            key={one.id}
            label={t('Remove Pronunciation')}
            onRemove={() =>
              session.change({ pronunciations: all.filter(({ id }) => id !== one.id) })
            }
          >
            <Cell>
              <TextInput
                aria-label={t('Text')}
                placeholder={t('Text')}
                value={one.text}
                onChange={(text) => change(one.id, { text })}
              />
            </Cell>
            <Cell>
              <TextInput
                aria-label={t('Spoken as')}
                placeholder={t('Spoken as')}
                value={one.say}
                onChange={(say) => change(one.id, { say })}
              />
            </Cell>
            <Cell width={118}>
              <Picker<string>
                aria-label={t('Program')}
                selection={one.app ?? ALL_APPS}
                options={[
                  { value: ALL_APPS, label: t('All Programs') },
                  ...apps.map(({ id, name }) => ({ value: id, label: name })),
                ]}
                onSelectionChange={(app) => change(one.id, { app: app === ALL_APPS ? null : app })}
              />
            </Cell>
            <Toggle
              aria-label={t('Match capital letters')}
              isOn={one.exact}
              onIsOnChange={(exact) => change(one.id, { exact })}
            />
          </Line>
        ))}
      </Rows>
    </Section>
  );
}
