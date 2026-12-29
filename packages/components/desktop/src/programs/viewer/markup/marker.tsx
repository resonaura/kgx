/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { ActionMenu, type MenuEntry } from '@kgx/ui';
import { useLocalize, useTranslation } from '../../../locale/i18n.js';
import type { ViewerSession, ViewerState } from '../session.js';
import { ViewerPill, ViewerTool } from '../tool.js';
import { MARK_COLORS } from '../types.js';
import { MARKUP_ICONS } from './icons.js';
import { Drop } from './palette.js';

/** Marks words of a document: the ones that are chosen, or else the ones that are chosen next. */
export function Marker({
  session,
  state,
}: {
  readonly session: ViewerSession;
  readonly state: ViewerState;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const [open, setOpen] = React.useState(false);
  const { textMark, markColor } = state;
  const items: readonly MenuEntry[] = [
    ...MARK_COLORS.map(([color, name]): MenuEntry => ({
      label: localize(name),
      icon: <Drop color={color} size={14} />,
      checked: textMark === 'highlight' && markColor === color,
      onSelect: () => session.markWords('highlight', color),
    })),
    'separator',
    {
      label: t('Underline'),
      shortcut: '⌃⌘U',
      checked: textMark === 'underline',
      onSelect: () => session.markWords('underline'),
    },
    {
      label: t('Strikethrough'),
      shortcut: '⌃⌘S',
      checked: textMark === 'strike',
      onSelect: () => session.markWords('strike'),
    },
  ];
  return (
    <ViewerPill>
      <ViewerTool
        label={t('Highlight')}
        icon={MARKUP_ICONS.highlighter}
        on={state.marking}
        onPress={() => session.toggleMarking()}
      />
      <ActionMenu
        open={open}
        onOpenChange={setOpen}
        items={items}
        aria-label={t('Highlight Style')}
        trigger={
          <ViewerTool
            label={t('Highlight Style')}
            icon="chevron-down"
            on={open}
            onPress={() => setOpen(!open)}
          />
        }
      />
    </ViewerPill>
  );
}
