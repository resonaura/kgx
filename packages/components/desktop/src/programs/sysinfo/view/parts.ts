/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { useTranslation } from '../../../locale/i18n.js';
import { useSystemTimeLocale } from '../../../locale/system.js';
import type { InfoLook, InfoSession } from '../session.js';
import { Words } from '../words.js';

export const useLook = ({ view }: InfoSession): InfoLook =>
  React.useSyncExternalStore(view.subscribe, view.state, view.state);

export function useWords(): Words {
  const t = useTranslation();
  const system = useSystemTimeLocale();
  return React.useMemo(() => new Words(t, system), [t, system]);
}
