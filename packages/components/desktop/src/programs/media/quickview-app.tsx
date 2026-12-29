/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { px } from '@kgx/ir';
import { Box, formatFileSize, Row, Stack, Text, useUiLanguage, type FileEntry } from '@kgx/ui';
import { useLocalize, useTranslation } from '../../locale/i18n.js';

/** Files gives this word to a program, in its list and beside other files. */
export const isApp = ({ kind }: Pick<FileEntry, 'kind'>): boolean => kind === 'Application';

export const APP_PANEL = { width: 600, height: 328 } as const;

/** A program has nothing to read: its icon, and what is known of it. */
export function QuickApp({
  entry,
  narrow,
}: {
  readonly entry: FileEntry;
  /** There is no room for the words beside the icon. */
  readonly narrow: boolean;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const language = useUiLanguage();
  const { icon, info, size, modified, name } = entry;
  const version = info?.['Version'];
  const system = info?.['System'];
  const side = narrow ? 148 : 204;
  const facts = [
    version === undefined ? '' : t('Version {version}', { version }),
    size === undefined ? '' : formatFileSize(size, language),
    modified === undefined
      ? ''
      : t('Last modified {date}', {
          date: new Intl.DateTimeFormat(language.locale, {
            dateStyle: 'medium',
            timeStyle: 'medium',
          }).format(modified),
        }),
    system === undefined ? '' : localize(system),
  ].filter(Boolean);
  const words = (
    <Stack gapPx={7} align={narrow ? 'center' : 'start'} style={{ layout: { minWidth: px(0) } }}>
      <Text size={21} weight={700} style={{ typography: { truncate: true } }}>
        {name}
      </Text>
      {facts.map((fact) => (
        <Text key={fact} size={13} tone="secondary">
          {fact}
        </Text>
      ))}
    </Stack>
  );
  const picture = (
    <Box dataKind="quick-view-app" style={{ layout: { flexShrink: 0 } }}>
      {typeof icon === 'function' ? icon(side) : null}
    </Box>
  );
  return narrow ? (
    <Stack gapPx={14} align="center" justify="center">
      {picture}
      {words}
    </Stack>
  ) : (
    <Row gapPx={40} align="center" justify="center">
      {picture}
      {words}
    </Row>
  );
}
