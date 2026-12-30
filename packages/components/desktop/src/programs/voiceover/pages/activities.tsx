/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { Button, LabeledContent, Picker, Section, Text, TextInput, Toggle } from '@kgx/ui';
import { useTranslation, type Message } from '../../../locale/i18n.js';
import {
  LEVELS,
  PUNCTUATIONS,
  type Activity,
  type Level,
  type Punctuation,
} from '../../../voiceover/settings.js';
import { LEVEL_NAMES, PUNCTUATION_NAMES } from '../names.js';
import { newId } from '../session.js';
import type { PageProps } from './parts.js';
import { useVoiceOptions } from './speech.js';

const SAME = 'same';

/** Without the wishes that are undefined: those stay as they are everywhere else. */
function without(activity: Activity, name: keyof Activity): Activity {
  const { [name]: _gone, ...kept } = activity;
  return { id: activity.id, name: activity.name, apps: activity.apps, ...kept };
}

export function ActivitiesPage({ session, settings }: PageProps): React.ReactElement {
  const t = useTranslation();
  const { activities } = settings;
  const [chosen, choose] = React.useState<string | null>(null);
  const activity = activities.find(({ id }) => id === chosen) ?? activities[0];
  const add = (): void => {
    const id = newId();
    session.change({ activities: [...activities, { id, name: t('New Activity'), apps: [] }] });
    choose(id);
  };
  return (
    <>
      <Section
        footer={t(
          'An activity changes how VoiceOver speaks while one of its programs is in front.',
        )}
      >
        {activity ? (
          <Picker<string>
            label={t('Activity')}
            selection={activity.id}
            options={activities.map(({ id, name }) => ({
              value: id,
              label: name.trim() || t('Untitled'),
            }))}
            onSelectionChange={choose}
          />
        ) : (
          <Text size={13} tone="secondary">
            {t('No Activities')}
          </Text>
        )}
        <LabeledContent label={t('voActivities')}>
          <Button onPress={add}>{t('Add Activity')}</Button>
          {activity && (
            <Button
              onPress={() =>
                session.change({ activities: activities.filter(({ id }) => id !== activity.id) })
              }
            >
              {t('Remove Activity')}
            </Button>
          )}
        </LabeledContent>
      </Section>
      {activity && (
        <One
          key={activity.id}
          session={session}
          settings={settings}
          activity={activity}
          change={(next) =>
            session.change({
              activities: activities.map((one) => (one.id === next.id ? next : one)),
            })
          }
        />
      )}
    </>
  );
}

function One({
  session,
  activity,
  settings,
  change,
}: PageProps & {
  readonly activity: Activity;
  readonly change: (activity: Activity) => void;
}): React.ReactElement {
  const t = useTranslation();
  const voices = useVoiceOptions(session, activity.voice || null);
  const taken = (app: string): boolean =>
    settings.activities.some(({ id, apps }) => id !== activity.id && apps.includes(app));
  const words = <T extends Level | Punctuation>(
    name: 'speech' | 'hints' | 'punctuation',
    label: Message,
    all: readonly T[],
    names: Readonly<Record<T, Message>>,
  ): React.ReactElement => (
    <Picker<string>
      label={t(label)}
      selection={activity[name] ?? SAME}
      options={[
        { value: SAME, label: t('No change') },
        ...all.map((one) => ({ value: one as string, label: t(names[one]) })),
      ]}
      onSelectionChange={(next) =>
        change(next === SAME ? without(activity, name) : { ...activity, [name]: next })
      }
    />
  );
  return (
    <>
      <Section header={t('Name')}>
        <TextInput
          aria-label={t('Name')}
          value={activity.name}
          onChange={(name) => change({ ...activity, name })}
        />
      </Section>
      <Section header={t('What changes')}>
        <Picker<string>
          label={t('Voice')}
          selection={activity.voice ?? SAME}
          options={[{ value: SAME, label: t('No change') }, ...voices]}
          onSelectionChange={(voice) =>
            change(voice === SAME ? without(activity, 'voice') : { ...activity, voice })
          }
        />
        <Picker<string>
          label={t('Rate')}
          selection={activity.rate === undefined ? SAME : String(activity.rate)}
          options={[
            { value: SAME, label: t('No change') },
            ...[10, 20, 30, 40, 50, 60, 70, 80, 90, 100].map((rate) => ({
              value: String(rate),
              label: `${rate}%`,
            })),
          ]}
          onSelectionChange={(rate) =>
            change(rate === SAME ? without(activity, 'rate') : { ...activity, rate: Number(rate) })
          }
        />
        {words('speech', 'Speech verbosity', LEVELS, LEVEL_NAMES)}
        {words('hints', 'Hints verbosity', LEVELS, LEVEL_NAMES)}
        {words('punctuation', 'Punctuation', PUNCTUATIONS, PUNCTUATION_NAMES)}
        <Picker<string>
          label={t('Quick Nav')}
          selection={activity.quick === undefined ? SAME : activity.quick ? 'on' : 'off'}
          options={[
            { value: SAME, label: t('No change') },
            { value: 'on', label: t('On') },
            { value: 'off', label: t('Off') },
          ]}
          onSelectionChange={(quick) =>
            change(
              quick === SAME ? without(activity, 'quick') : { ...activity, quick: quick === 'on' },
            )
          }
        />
      </Section>
      <Section header={t('Programs')} footer={t('A program can be in one activity only.')}>
        {session.host.apps().map(({ id, name }) => (
          <Toggle
            key={id}
            label={name}
            isOn={activity.apps.includes(id)}
            isDisabled={taken(id)}
            onIsOnChange={(on) =>
              change({
                ...activity,
                apps: on ? [...activity.apps, id] : activity.apps.filter((app) => app !== id),
              })
            }
          />
        ))}
      </Section>
    </>
  );
}
