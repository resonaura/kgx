/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { px } from '@kgx/ir';
import { Button, LabeledContent, Section, Text, TextInput, Toggle } from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import { phraseWords } from '../../../locale/phrase.js';
import { ROTOR_NAMES } from '../../../voiceover/lists.js';
import {
  GROUPINGS,
  LEVELS,
  MOUSE_WAYS,
  PUNCTUATIONS,
  ROTOR_KINDS,
} from '../../../voiceover/settings.js';
import { brailleOf } from '../../../voiceover/speak/braille.js';
import { BrailleDots } from '../../../voiceover/view/dots.js';
import { GROUPING_NAMES, LEVEL_NAMES, MOUSE_NAMES, PUNCTUATION_NAMES } from '../names.js';
import { Amount, Flag, percent, Pick, type PageProps } from './parts.js';

export function GeneralPage(props: PageProps): React.ReactElement {
  const t = useTranslation();
  const { session, settings } = props;
  return (
    <>
      <Section footer={t('Command-F5 turns VoiceOver on and off from anywhere.')}>
        <Flag {...props} name="on" label="VoiceOver" />
      </Section>
      <Section
        header={t('Greeting')}
        footer={t('VoiceOver says this when it starts. Without words of yours it says its own.')}
      >
        <TextInput
          aria-label={t('Greeting')}
          value={settings.greeting}
          placeholder={t('Welcome to VoiceOver.')}
          onChange={(greeting) => session.change({ greeting })}
        />
      </Section>
      <Section footer={t('Shortcuts can turn VoiceOver on or off, and let it say something.')}>
        <Flag
          {...props}
          name="controlled"
          label="Allow VoiceOver to be controlled with Shortcuts"
        />
      </Section>
      <Section
        header={t('Portable Preferences')}
        footer={t('A file with these preferences brings them to another computer.')}
      >
        <LabeledContent label={t('VoiceOver preferences')}>
          <Button onPress={() => void session.import()}>{t('Import…')}</Button>
          <Button onPress={() => void session.export()}>{t('Export…')}</Button>
        </LabeledContent>
      </Section>
    </>
  );
}

export function VerbosityPage({ session, settings }: PageProps): React.ReactElement {
  const t = useTranslation();
  return (
    <>
      <Section
        header={t('Speech')}
        footer={t(
          'Low says the name of an item and its state. Medium adds what it is, and High its place among the others.',
        )}
      >
        <Pick
          label="Speech verbosity"
          value={settings.speech}
          all={LEVELS}
          names={LEVEL_NAMES}
          onPick={(speech) => session.change({ speech })}
        />
      </Section>
      <Section
        header={t('Text')}
        footer={t('While you type, Medium says each word, and High each letter too.')}
      >
        <Pick
          label="Text verbosity"
          value={settings.text}
          all={LEVELS}
          names={LEVEL_NAMES}
          onPick={(text) => session.change({ text })}
        />
        <Pick
          label="Punctuation"
          value={settings.punctuation}
          all={PUNCTUATIONS}
          names={PUNCTUATION_NAMES}
          onPick={(punctuation) => session.change({ punctuation })}
        />
      </Section>
      <Section
        header={t('Announcements')}
        footer={t(
          'Low tells only of what is urgent. The others tell of every change that a program announces.',
        )}
      >
        <Pick
          label="Announcements verbosity"
          value={settings.news}
          all={LEVELS}
          names={LEVEL_NAMES}
          onPick={(news) => session.change({ news })}
        />
      </Section>
      <Section
        header={t('Hints')}
        footer={t('Medium explains only what is not used by a press. Low gives no hints.')}
      >
        <Pick
          label="Hints verbosity"
          value={settings.hints}
          all={LEVELS}
          names={LEVEL_NAMES}
          onPick={(hints) => session.change({ hints })}
        />
      </Section>
    </>
  );
}

export function NavigationPage(props: PageProps): React.ReactElement {
  const t = useTranslation();
  const { session, settings } = props;
  return (
    <>
      <Section
        header={t('Grouping behavior')}
        footer={t(
          'A group that is entered is one item until you go into it with Control-Option-Shift-Down Arrow.',
        )}
      >
        <Pick
          label="Groups"
          value={settings.grouping}
          all={GROUPINGS}
          names={GROUPING_NAMES}
          onPick={(grouping) => session.change({ grouping })}
        />
      </Section>
      <Section
        header={t('Keyboard')}
        footer={t(
          'With both of them on, the keyboard focus and the VoiceOver cursor stay together.',
        )}
      >
        <Flag {...props} name="takesFocus" label="Keyboard focus follows VoiceOver cursor" />
        <Flag {...props} name="followsFocus" label="VoiceOver cursor follows keyboard focus" />
      </Section>
      <Section
        header={t('Mouse')}
        footer={t(
          'Only the hand moves the pointer here: no program may put it somewhere by itself.',
        )}
      >
        <Pick
          label="Mouse pointer"
          value={settings.mouse}
          all={MOUSE_WAYS}
          names={MOUSE_NAMES}
          onPick={(mouse) => session.change({ mouse })}
        />
      </Section>
    </>
  );
}

export function WebPage(props: PageProps): React.ReactElement {
  const t = useTranslation();
  const { session, settings } = props;
  const { rotor } = settings;
  return (
    <>
      <Section
        header={t('Navigation rotor')}
        footer={t(
          'The rotor, Control-Option-U, has a list of each of these that a window or a page has.',
        )}
      >
        {ROTOR_KINDS.map((kind) => (
          <Toggle
            key={kind}
            label={t(ROTOR_NAMES[kind])}
            isOn={rotor.includes(kind)}
            onIsOnChange={(on) =>
              session.change({
                rotor: ROTOR_KINDS.filter((one) => (one === kind ? on : rotor.includes(one))),
              })
            }
          />
        ))}
      </Section>
      <Section header={t('When something changes')}>
        <Flag {...props} name="live" label="Announce live regions" />
        <Flag {...props} name="summary" label="Speak a summary of a window or a page" />
      </Section>
    </>
  );
}

export function VisualsPage(props: PageProps): React.ReactElement {
  const t = useTranslation();
  const { settings, session } = props;
  return (
    <>
      <Section header={t('VoiceOver cursor')}>
        <Flag {...props} name="cursor" label="Show VoiceOver cursor" />
        <Amount
          {...props}
          name="magnify"
          label="Magnification of its text"
          min={1}
          max={4}
          step={0.25}
          show={(value) => (value === 1 ? t('Off') : `${value}×`)}
        />
      </Section>
      <Section header={t('Caption Panel')}>
        <Flag {...props} name="caption" label="Show Caption Panel" />
        <Amount
          {...props}
          name="captionSize"
          label="Font size"
          min={12}
          max={48}
          disabled={!settings.caption}
          show={(value) => `${value}`}
        />
        <Amount
          {...props}
          name="captionClear"
          label="Transparency"
          max={80}
          disabled={!settings.caption && !settings.braille}
          show={percent}
        />
        <LabeledContent label={t('Position')}>
          <Button
            disabled={settings.captionAt === null}
            onPress={() => session.change({ captionAt: null })}
          >
            {t('Reset')}
          </Button>
        </LabeledContent>
      </Section>
      <Section header={t('Braille Panel')}>
        <Flag {...props} name="braille" label="Show Braille Panel" />
      </Section>
      <Section
        footer={t(
          'The whole screen is black while VoiceOver runs. Control-Option-Shift-F11 opens it again.',
        )}
      >
        <Flag {...props} name="curtain" label="Screen Curtain" />
      </Section>
    </>
  );
}

const SAMPLE = 'VoiceOver 27';

export function BraillePage(props: PageProps): React.ReactElement {
  const t = useTranslation();
  const { session, settings } = props;
  const { dots } = settings;
  return (
    <>
      <Section
        header={t('Braille Panel')}
        footer={t(
          'The panel shows uncontracted braille on the screen. Braille displays are not supported yet.',
        )}
      >
        <Flag {...props} name="braille" label="Show Braille Panel" />
        <Pick
          label="Signs"
          value={dots === 8 ? 'eight' : 'six'}
          all={['six', 'eight'] as const}
          names={{ six: 'Six dot', eight: 'Eight dot' }}
          onPick={(one) => session.change({ dots: one === 'eight' ? 8 : 6 })}
        />
        <Amount
          {...props}
          name="cells"
          label="Signs in a line"
          min={12}
          max={80}
          show={(value) => `${value}`}
        />
        <Flag {...props} name="brailleText" label="Show the letters above the signs" />
      </Section>
      <Section header={t('Example')}>
        <LabeledContent label={SAMPLE}>
          <BrailleDots
            cells={brailleOf(SAMPLE, dots)}
            size={dots === 8 ? 20 : 15}
            dots={dots}
            color="textPrimary"
          />
        </LabeledContent>
      </Section>
    </>
  );
}

export function Note({ session }: Pick<PageProps, 'session'>): React.ReactElement | null {
  const t = useTranslation();
  const { note } = React.useSyncExternalStore(
    session.look.subscribe,
    session.look.state,
    session.look.state,
  );
  if (!note) return null;
  return (
    <Text
      size={12.5}
      tone={note.bad ? 'critical' : 'secondary'}
      role="status"
      style={{ layout: { padding: { left: px(4) } } }}
    >
      {phraseWords(note.said, t)}
    </Text>
  );
}
