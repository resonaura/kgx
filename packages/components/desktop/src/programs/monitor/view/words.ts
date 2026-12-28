/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { useTranslation } from '../../../locale/i18n.js';
import { useSystemTimeLocale } from '../../../locale/system.js';
import type { Row } from '../model/derive.js';
import { Formats } from '../model/formats.js';

export function useFormats(): Formats {
  const system = useSystemTimeLocale();
  return React.useMemo(() => new Formats(system), [system]);
}

/** The name of a process, and that it does not answer where that is so. */
export function useProcessName(): (row: Row) => string {
  const t = useTranslation();
  return React.useCallback(
    (row) => (row.responding ? row.name : t('{name} (Not Responding)', { name: row.name })),
    [t],
  );
}
