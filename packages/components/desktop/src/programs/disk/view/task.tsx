/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial } from '@kgx/ir';
import { Box, KgxIcon, ProgressBar, Row, ScrollView, Stack, Text } from '@kgx/ui';
import { useTranslation, type Message } from '../../../locale/i18n.js';
import { phraseWords } from '../../../locale/phrase.js';
import { Ask } from '../../ask.js';
import type { DiskSession, DiskTask } from '../session.js';
import { SIGNS } from '../signs.js';

const ENDS: Readonly<Record<Exclude<DiskTask['end'], 'running'>, Message>> = {
  done: 'Done',
  failed: 'It did not work.',
  stopped: 'Stopped',
};

/** How something goes that takes a while, with all that it tells. */
export function TaskSheet({
  session,
  task,
}: {
  readonly session: DiskSession;
  readonly task: DiskTask;
}) {
  const t = useTranslation();
  const { end, lines, share, title, mayStop } = task;
  const runs = end === 'running';
  return (
    <Ask
      title={t(title.text, title.values)}
      confirm={runs ? 'Stop' : 'Done'}
      {...(runs ? {} : { cancel: 'Close' })}
      width={460}
      disabled={runs && !mayStop}
      onConfirm={() => (runs ? session.stop() : session.closeTask())}
      onClose={() => session.closeTask()}
    >
      <Stack gapPx={12}>
        {runs ? (
          <ProgressBar
            aria-label={t(title.text, title.values)}
            {...(share === undefined ? { isIndeterminate: true } : { value: share * 100 })}
          />
        ) : (
          <Row align="center" gapPx={8}>
            <KgxIcon
              icon={end === 'done' ? SIGNS.done : SIGNS.failed}
              size={20}
              color={colorToken(end === 'done' ? 'success' : 'critical')}
            />
            <Text size={13} weight={600} role="status">
              {t(ENDS[end])}
            </Text>
          </Row>
        )}
        <ScrollView
          style={{
            layout: { height: px(130), padding: insets(8, 10) },
            corners: corners(9, 'superellipse', 1.4),
            material: new SolidMaterial(colorToken('textPrimary', 0.06)),
          }}
        >
          <Box ariaLabel={t('Details')}>
            {lines.map((line, at) => (
              <Text key={at} size={11} mono asParagraph>
                {phraseWords(line, t)}
              </Text>
            ))}
          </Box>
        </ScrollView>
      </Stack>
    </Ask>
  );
}
