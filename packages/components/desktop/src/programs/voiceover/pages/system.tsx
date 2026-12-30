/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { pct, px } from '@kgx/ir';
import {
  Box,
  Button,
  LabeledContent,
  Progress,
  Section,
  Text,
  TextArea,
  useUiLanguage,
} from '@kgx/ui';
import {
  PACK,
  PACK_BYTES,
  type PackState,
  type VoicePack,
} from '../../../core/speech/neural/pack.js';
import { useTranslation, type Message } from '../../../locale/i18n.js';
import type { UtilitySession } from '../session.js';
import { lines } from './parts.js';

const FAILED: Readonly<Record<'network' | 'room' | 'broken', Message>> = {
  network: 'The connection broke. What has come is kept.',
  room: 'There is not enough room on the disk.',
  broken: 'A file came damaged.',
};

/** The voice of the system: what it is, and its files, which come only when they are asked for. */
export function SystemVoice({ pack }: { readonly pack: VoicePack }): React.ReactElement {
  const t = useTranslation();
  const { locale = 'en' } = useUiLanguage();
  const state = React.useSyncExternalStore(pack.subscribe, pack.state, pack.state);
  const size = new Intl.NumberFormat(locale, {
    style: 'unit',
    unit: 'megabyte',
    maximumFractionDigits: 0,
  }).format(PACK_BYTES / 1e6);
  return (
    <Section
      header={t('System Voice')}
      footer={`${t('A natural voice in 31 languages. It works on this computer, and what it says stays here.')} ${t(
        '{name} by {maker}, licence {licence}: {page}',
        { name: PACK.name, maker: PACK.by, licence: PACK.licence, page: PACK.page },
      )}`}
    >
      <LabeledContent label={PACK.name}>
        <Now state={state} size={size} />
        <Act state={state} pack={pack} />
      </LabeledContent>
    </Section>
  );
}

function Now({
  state,
  size,
}: {
  readonly state: PackState;
  readonly size: string;
}): React.ReactElement {
  const t = useTranslation();
  if (state.kind === 'getting')
    return (
      <Progress
        aria-label={t('Downloading…')}
        value={state.got}
        style={{ layout: { width: px(130) } }}
      />
    );
  const failed = state.kind === 'failed';
  return (
    <Text size={12} tone={failed ? 'critical' : 'secondary'} {...(failed ? { role: 'alert' } : {})}>
      {failed ? t(FAILED[state.reason]) : size}
    </Text>
  );
}

function Act({
  state: { kind },
  pack,
}: {
  readonly state: PackState;
  readonly pack: VoicePack;
}): React.ReactElement {
  const t = useTranslation();
  if (kind === 'getting') return <Button onPress={pack.cancel}>{t('Cancel')}</Button>;
  if (kind === 'here') return <Button onPress={pack.remove}>{t('Remove')}</Button>;
  return <Button onPress={pack.get}>{t(kind === 'failed' ? 'Try Again' : 'Download')}</Button>;
}

/** Any words, spoken as the voice is set now. */
export function Trial({
  session,
  speaking,
  silent,
}: {
  readonly session: UtilitySession;
  readonly speaking: boolean;
  readonly silent: boolean;
}): React.ReactElement {
  const t = useTranslation();
  const { locale = 'en' } = useUiLanguage();
  const [text, setText] = React.useState('');
  const sample = t('This is how VoiceOver speaks.');
  return (
    <Section header={t('Try this voice')}>
      <Box
        style={{ layout: { display: 'flex', direction: 'column', gap: px(10), width: pct(100) } }}
      >
        <TextArea
          ariaLabel={t('Try this voice')}
          value={text}
          placeholder={sample}
          onChange={setText}
          style={lines(64)}
        />
        <Box style={{ layout: { display: 'flex', direction: 'row', justifyContent: 'end' } }}>
          <Button
            disabled={silent}
            onPress={() =>
              speaking
                ? session.host.speech?.stop()
                : session.sample(text.trim() || sample, languageOf(text, locale))
            }
          >
            {t(speaking ? 'Stop' : 'Listen')}
          </Button>
        </Box>
      </Box>
    </Section>
  );
}

const SCRIPTS: readonly (readonly [RegExp, readonly [string, ...string[]]])[] = [
  [/[іїєґ]/iu, ['uk']],
  [/\p{Script=Cyrillic}/u, ['ru', 'uk', 'bg']],
  [/[\p{Script=Hiragana}\p{Script=Katakana}]/u, ['ja']],
  [/\p{Script=Hangul}/u, ['ko']],
  [/\p{Script=Han}/u, ['zh', 'ja']],
  [/\p{Script=Arabic}/u, ['ar']],
  [/\p{Script=Greek}/u, ['el']],
  [/\p{Script=Devanagari}/u, ['hi']],
];
/** Letters of another script than that of the person are of another language. */
export function languageOf(text: string, locale: string): string {
  const [own = 'en'] = locale.split('-');
  const found = SCRIPTS.find(([letters]) => letters.test(text))?.[1];
  if (found) return found.includes(own) ? locale : found[0];
  const latin = /\p{Script=Latin}/u.test(text);
  return latin && SCRIPTS.some(([, ones]) => ones.includes(own)) ? 'en' : locale;
}
