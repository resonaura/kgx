/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { pct, px } from '@kgx/ir';
import { Box, Button, Modal, Pressable, Row, Stack, Text, TextInput, VirtualList } from '@kgx/ui';
import { useTranslation, type Message } from '../locale/i18n.js';
import {
  coverageOf,
  nameIn,
  languageNames,
  ownName,
  searchLanguages,
  type Coverage,
} from '../locale/languages/list.js';

export const COVERAGE: Readonly<Record<Coverage, Message>> = {
  full: 'languageFull',
  partial: 'languagePartial',
  draft: 'languageDraft',
  formats: 'languageFormats',
  none: 'languageNone',
};

/** The search and the note stay in sight with it. */
const LIST_HEIGHT = 216;

/** Every language there is a name for, those of the region first. */
export function LanguagePicker({
  locale,
  region,
  chosen,
  select,
  close,
}: {
  locale: string;
  region: string;
  chosen: readonly string[];
  select: (tag: string) => void;
  close: () => void;
}) {
  const t = useTranslation();
  const [query, search] = React.useState('');
  const names = React.useMemo(() => languageNames(locale), [locale]);
  const found = React.useMemo(
    () => searchLanguages(query, region, names).filter((tag) => !chosen.includes(tag)),
    [query, region, names, chosen],
  );
  return (
    <Modal
      open
      title={t('languages')}
      onOpenChange={(open) => {
        if (!open) close();
      }}
      footer={<Button onClick={close}>{t('cancel')}</Button>}
    >
      <Stack gapPx={10}>
        <TextInput
          autoFocus
          ariaLabel={t('languageSearch')}
          placeholder={t('languageSearch')}
          value={query}
          onChange={search}
          onSubmit={() => {
            if (found[0] && query.trim()) select(found[0]);
          }}
        />
        {found.length === 0 ? (
          <Box style={{ layout: { height: px(LIST_HEIGHT) } }}>
            <Text>{t('noResults')}</Text>
          </Box>
        ) : (
          <VirtualList
            items={found}
            getKey={String}
            rowHeight={46}
            resetKey={query}
            ariaLabel={t('languages')}
            style={{ layout: { height: px(LIST_HEIGHT) } }}
            renderItem={(tag) => (
              <Pressable
                ariaLabel={ownName(tag)}
                onActivate={() => select(tag)}
                style={{ layout: { width: pct(100), height: pct(100) } }}
              >
                <Row gapPx={12} justify="between" style={{ layout: { width: pct(100) } }}>
                  <Stack gapPx={1} style={{ layout: { minWidth: px(0), flexGrow: 1 } }}>
                    <Text style={{ typography: { truncate: true } }}>{ownName(tag)}</Text>
                    <Text size={12} tone="secondary" style={{ typography: { truncate: true } }}>
                      {nameIn(names, tag)}
                    </Text>
                  </Stack>
                  <Text size={12} tone="secondary">
                    {t(COVERAGE[coverageOf(tag)])}
                  </Text>
                </Row>
              </Pressable>
            )}
          />
        )}
        <Text size={12} tone="secondary">
          {t('languageNote')}
        </Text>
      </Stack>
    </Modal>
  );
}
