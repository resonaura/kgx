/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { insets, pct, px } from '@kgx/ir';
import { Box, Button, Pressable, Row, Spinner, Stack, Text } from '@kgx/ui';
import { useLocalize, useTranslation } from '../../../locale/i18n.js';
import { phraseWords } from '../../../locale/phrase.js';
import { formatMoment, useSystemTimeLocale } from '../../../locale/system.js';
import type { Recording } from '../library/types.js';
import { clockOf, nameOf } from '../library/view.js';
import type { VoiceSession } from '../session.js';
import { Clock, OptionsTool, RecordButton, Taking, Transport } from './controls.js';
import { useLook } from './drawing.js';
import { NameField } from './sidebar.js';
import { Overview, Wave } from './wave.js';
import { Transcript } from './words.js';

/** The clock, the buttons and what is around them, below the wave. */
const FOOT = 246;
const HEAD = 74;

/** What is done with the part between the yellow handles. */
function EditTools({ session }: { readonly session: VoiceSession }): React.ReactElement {
  const t = useTranslation();
  const { selection, tape } = useLook(session);
  const some = selection !== null && selection.to - selection.from > 0.02;
  const all = some && tape !== null && selection.to - selection.from > tape.seconds - 0.02;
  return (
    <Row
      gapPx={8}
      align="center"
      justify="center"
      style={{ layout: { height: px(54), flexShrink: 0 } }}
    >
      <Button disabled={!some || all} onClick={() => session.trim()}>
        {t('Trim')}
      </Button>
      <Button disabled={!some || all} destructive onClick={() => session.cut()}>
        {t('Delete')}
      </Button>
      <Button onClick={() => session.select(null)}>{t('Cancel')}</Button>
    </Row>
  );
}

/** The recording that is open: its name, its wave or its words, and what plays it. */
export function Stage({
  session,
  recording,
  width,
  height,
}: {
  readonly session: VoiceSession;
  readonly recording: Recording | undefined;
  readonly width: number;
  readonly height: number;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const system = useSystemTimeLocale();
  const { pane, busy, trouble, editing, naming, taking, selection, tape } = useLook(session);
  const notice = (trouble ?? busy) !== null;
  const says = (
    <Row
      gapPx={8}
      align="center"
      justify="center"
      style={{ layout: { height: px(26), flexShrink: 0, padding: insets(0, 20) } }}
    >
      {busy !== null && <Spinner size="sm" />}
      {notice && (
        <Text
          size={12}
          role={trouble === null ? 'status' : 'alert'}
          tone={trouble === null ? 'muted' : 'critical'}
          style={{ typography: { truncate: true } }}
        >
          {phraseWords(trouble ?? busy ?? '', t)}
        </Text>
      )}
    </Row>
  );

  if (!recording)
    return (
      <Stack
        gapPx={6}
        align="center"
        justify="center"
        style={{ layout: { flexGrow: 1, width: pct(100) } }}
      >
        <Box style={{ layout: { flexGrow: 1 } }} />
        <Text size={20} weight={700} tone="secondary">
          {t('No Recording Selected')}
        </Text>
        <Text size={13} tone="muted">
          {t('Click the Record button to start a Voice Memo')}
        </Text>
        <Box style={{ layout: { flexGrow: 1 } }} />
        {says}
        <RecordButton session={session} />
        <Box style={{ layout: { height: px(20), flexShrink: 0 } }} />
      </Stack>
    );
  const name = localize(nameOf(recording, t));
  const side = Math.min(120, (width - 210) / 2);
  const wave = Math.max(80, height - FOOT - HEAD);
  return (
    <Stack gapPx={0} align="center" style={{ layout: { flexGrow: 1, width: pct(100) } }}>
      <Stack
        gapPx={3}
        align="center"
        justify="center"
        style={{ layout: { height: px(HEAD), width: pct(100), padding: insets(0, 30) } }}
      >
        {naming === `${recording.id} above` ? (
          <Box style={{ layout: { width: px(Math.min(420, width - 60)) } }}>
            <NameField session={session} recording={recording} size={21} align="center" />
          </Box>
        ) : (
          <Pressable
            ariaLabel={`${t('Rename')}: ${name}`}
            disabled={recording.deleted !== null}
            onActivate={() => session.set({ naming: `${recording.id} above` })}
            style={{ layout: { maxWidth: pct(100), padding: insets(0, 6) }, cursor: 'text' }}
          >
            <Text
              size={21}
              weight={700}
              role="heading"
              style={{ typography: { truncate: true, lineHeight: 1.35 } }}
            >
              {name}
            </Text>
          </Pressable>
        )}
        <Text size={12.5} tone="muted" style={{ typography: { tabularNums: true } }}>
          {[
            formatMoment(system, recording.made, { dateStyle: 'long', timeStyle: 'short' }),
            ...(taking === 'yes' ? [] : [clockOf(recording.seconds, false)]),
          ].join(' · ')}
        </Text>
      </Stack>
      {pane === 'words' && !editing ? (
        <Box
          style={{
            layout: {
              display: 'flex',
              direction: 'column',
              height: px(wave),
              width: pct(100),
              flexShrink: 0,
            },
          }}
        >
          <Transcript key={recording.id} session={session} recording={recording} />
        </Box>
      ) : (
        <Wave session={session} width={width} height={wave} />
      )}
      <Overview session={session} width={Math.max(120, width - 40)} />
      {says}
      <Clock session={session} />
      <Box style={{ layout: { height: px(4), flexShrink: 0 } }} />
      <Row
        justify="between"
        align="center"
        style={{ layout: { width: px(width - 40), height: px(50), flexShrink: 0 } }}
      >
        <Row style={{ layout: { width: px(side) } }}>
          <OptionsTool session={session} recording={recording} />
        </Row>
        <Transport session={session} />
        <Row justify="end" style={{ layout: { width: px(side) } }}>
          {editing && !selection && (
            <Button
              disabled={taking === 'yes' || !tape}
              onClick={() => session.select({ from: 0, to: tape?.seconds ?? 0 })}
            >
              {t('Trim')}
            </Button>
          )}
        </Row>
      </Row>
      <Box style={{ layout: { height: px(6), flexShrink: 0 } }} />
      {editing && selection ? <EditTools session={session} /> : <Taking session={session} />}
    </Stack>
  );
}
