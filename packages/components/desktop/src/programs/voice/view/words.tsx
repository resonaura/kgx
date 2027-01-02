/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { Button, Pressable, Row, ScrollView, Stack, Text, Toggle } from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import type { Recording, Word } from '../library/types.js';
import { wordAt, wordsWith } from '../library/view.js';
import type { VoiceSession } from '../session.js';
import { useFrames, useLook, usePlace, useVoice } from './drawing.js';

/** So long a silence begins another paragraph. */
const BREAK = 1.6;

function paragraphs(words: readonly Word[]): readonly (readonly number[])[] {
  const all: number[][] = [];
  words.forEach((word, at) => {
    const before = words[at - 1];
    if (!before || word.from - before.to > BREAK) all.push([]);
    all.at(-1)?.push(at);
  });
  return all;
}

const Say = React.memo(function Say({
  word,
  past,
  now,
  found,
  onPress,
}: {
  readonly word: Word;
  readonly past: boolean;
  readonly now: boolean;
  readonly found: boolean;
  readonly onPress: (word: Word) => void;
}): React.ReactElement {
  return (
    <Pressable
      ariaCurrent={now}
      onActivate={() => onPress(word)}
      style={{
        layout: { padding: insets(1, 3.5) },
        corners: corners(6, 'superellipse', 1.4),
        material: new SolidMaterial(
          now
            ? colorToken('hueRed', 0.16)
            : found
              ? colorToken('hueYellow', 0.4)
              : transparentColor,
        ),
        states: now
          ? {}
          : { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.07)) } },
      }}
    >
      <Text
        size={19}
        weight={600}
        style={{
          typography: {
            lineHeight: 1.35,
            color: past || now ? colorToken('textPrimary') : colorToken('textMuted'),
          },
        }}
      >
        {word.text}
      </Text>
    </Pressable>
  );
});

/** What was said. A word leads to where it was said, and the words follow the sound. */
export function Transcript({
  session,
  recording,
}: {
  readonly session: VoiceSession;
  readonly recording: Recording;
}): React.ReactElement {
  const t = useTranslation();
  const { taking, playing, query, busy, tape, transcribingId } = useLook(session);
  const { preferences } = useVoice(session);
  usePlace(session);
  const [, again] = React.useReducer((count: number) => count + 1, 0);
  useFrames(playing || taking === 'yes', again, 100);
  const { words } = recording;
  const at = words ? wordAt(words, session.at()) : -1;
  const found = React.useMemo(() => new Set(wordsWith(words, query)), [words, query]);
  const parts = React.useMemo(() => paragraphs(words ?? []), [words]);
  const [press] = React.useState(() => (word: Word) => session.seek(word.from));
  const { speech } = session.host;

  if (!words || words.length === 0) {
    const heard = taking === 'yes' && preferences.transcribe;
    const bgWorking = transcribingId === recording.id;
    return (
      <Stack
        gapPx={12}
        align="center"
        justify="center"
        style={{ layout: { flexGrow: 1, width: pct(100), padding: insets(20) } }}
      >
        <Text size={17} weight={600} tone="secondary">
          {heard
            ? t('Listening…')
            : bgWorking
              ? t('Transcribing in background…')
              : t(words ? 'No Speech Found' : 'No Transcript')}
        </Text>
        {!heard && (
          <Text
            size={13}
            tone="muted"
            style={{ layout: { maxWidth: px(360) }, typography: { align: 'center' } }}
          >
            {bgWorking
              ? t('Whisper is transcribing this recording at low CPU priority.')
              : speech
                ? t('The words of a recording appear here, and a word leads to where it was said.')
                : t('Install Whisper or configure Speech Transcription in System Settings.')}
          </Text>
        )}
        {speech?.read && taking === 'no' && !bgWorking && (
          <Button disabled={busy !== null || !tape} onClick={() => void session.transcribe()}>
            {t('Transcribe')}
          </Button>
        )}
        {speech?.live && (
          <Stack gapPx={6} style={{ layout: { width: px(300) } }}>
            <Toggle
              label={t('Transcribe While Recording')}
              isOn={preferences.transcribe}
              onIsOnChange={(transcribe) => session.prefer({ transcribe })}
            />
            {speech.sends && (
              <Text size={11.5} tone="muted" style={{ typography: { align: 'center' } }}>
                {t('The browser may send what you say to its maker to write it down.')}
              </Text>
            )}
          </Stack>
        )}
      </Stack>
    );
  }
  return (
    <ScrollView
      ariaLabel={t('Transcript')}
      style={{ layout: { flexGrow: 1, minHeight: px(0), width: pct(100) } }}
    >
      <Stack gapPx={16} style={{ layout: { padding: insets(12, 28, 24, 28) } }}>
        {parts.map((part) => (
          <Row wrap key={part[0]} gapPx={0}>
            {part.map((index) => {
              const word = words[index];
              return (
                word && (
                  <Say
                    key={index}
                    word={word}
                    past={index < at}
                    now={index === at}
                    found={found.has(word)}
                    onPress={press}
                  />
                )
              );
            })}
          </Row>
        ))}
      </Stack>
    </ScrollView>
  );
}
