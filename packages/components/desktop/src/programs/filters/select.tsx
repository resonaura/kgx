/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { Select } from '@kgx/ui';
import { isMessage, useTranslation } from '../../locale/i18n.js';
import { isBuiltIn, type ColorFilter, type FilterBook } from './filter.js';

const NONE = 'none';

/** Filters by their names. Those of the system have one in every language. */
export function useFilters(book: FilterBook): {
  readonly all: readonly ColorFilter[];
  readonly nameOf: (filter: ColorFilter) => string;
} {
  const t = useTranslation();
  const all = React.useSyncExternalStore(book.subscribe, book.state, book.state);
  React.useEffect(book.refresh, [book]);
  return {
    all,
    nameOf: (filter) =>
      isBuiltIn(filter) && isMessage(filter.name) ? t(filter.name) : filter.name,
  };
}

export function FilterSelect({
  book,
  value,
  onChange,
}: {
  readonly book: FilterBook;
  readonly value: string | null;
  readonly onChange: (filter: ColorFilter | undefined) => void;
}): React.ReactElement {
  const t = useTranslation();
  const { all, nameOf } = useFilters(book);
  return (
    <Select<string>
      size="sm"
      aria-label={t('Filter')}
      value={all.some(({ id }) => id === value) ? value : NONE}
      items={[
        { value: NONE, label: t('None') },
        ...all.map((one) => ({ value: one.id, label: nameOf(one) })),
      ]}
      onChange={(next) => onChange(all.find(({ id }) => id === next))}
    />
  );
}
