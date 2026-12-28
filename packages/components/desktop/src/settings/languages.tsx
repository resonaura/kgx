/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { px } from '@kgx/ir';
import { Box, Button, Modal, Pressable, Row, Stack, Text, TextInput } from '@kgx/ui';
import { useTranslation, type Message } from '../locale/i18n.js';
import {
  coverageOf,
  nameIn,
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
/** Rows drawn at once: there are over a thousand languages. */
const PAGE = 40;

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
  const [shown, show] = React.useState(PAGE);
  const names = React.useMemo(
    () => new Intl.DisplayNames(locale, { type: 'language', fallback: 'none' }),
    [locale],
  );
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
          onChange={(text) => {
            search(text);
            show(PAGE);
          }}
          onSubmit={() => {
            if (found[0] && query.trim()) select(found[0]);
          }}
        />
        <Box style={{ layout: { height: px(268), overflow: 'auto' } }}>
          <Stack gapPx={8}>
            {!found.length && <Text>{t('noResults')}</Text>}
            {found.slice(0, shown).map((tag) => (
              <Pressable key={tag} ariaLabel={ownName(tag)} onActivate={() => select(tag)}>
                <Row gapPx={12} justify="between">
                  <Stack gapPx={1}>
                    <Text>{ownName(tag)}</Text>
                    <Text size={12} tone="secondary">
                      {nameIn(names, tag)}
                    </Text>
                  </Stack>
                  <Text size={12} tone="secondary">
                    {t(COVERAGE[coverageOf(tag)])}
                  </Text>
                </Row>
              </Pressable>
            ))}
            {found.length > shown && (
              <Button size="sm" onClick={() => show(shown + PAGE)}>
                {t('Show More')}
              </Button>
            )}
          </Stack>
        </Box>
        <Text size={12} tone="secondary">
          {t('languageNote')}
        </Text>
      </Stack>
    </Modal>
  );
}
