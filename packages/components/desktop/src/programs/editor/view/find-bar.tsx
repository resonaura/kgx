/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { Box, Button, Input, KgxIcon, Pressable, Text } from '@kgx/ui';
import type { EditorSession } from '../session.js';
import { ACCENT, CLEAR } from '../surface/look.js';
import { Tool, useEditorState } from './parts.js';
import { useTranslation, useLocalize } from '../../../locale/i18n.js';

function ModeChip({
  label,
  title,
  active,
  onClick,
}: {
  readonly label: string;
  readonly title: string;
  readonly active: boolean;
  readonly onClick: () => void;
}) {
  const localize = useLocalize();
  return (
    <Pressable
      ariaLabel={localize(title)}
      title={localize(title)}
      ariaPressed={active}
      onActivate={onClick}
      style={{
        layout: {
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          height: px(24),
          padding: insets(0, 6),
          flexShrink: 0,
        },
        corners: corners(6, 'superellipse', 1.4),
        material: new SolidMaterial(active ? ACCENT : colorToken('textPrimary', 0.06)),
      }}
    >
      <Text
        mono
        size={11}
        weight={600}
        style={{ typography: { color: colorToken(active ? 'accentForeground' : 'textSecondary') } }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/** Find & Replace bar with case-sensitive, whole-word and regular expression toggles. */
export function FindBar({ session }: { readonly session: EditorSession }) {
  const t = useTranslation();
  const { find } = useEditorState(session);
  const tab = session.activeTab();
  React.useSyncExternalStore(tab.writer.subscribe, tab.writer.state, tab.writer.state);

  if (!find) return null;
  const hits = session.hits();
  const count = hits.length;
  const shownIndex = count > 0 ? (find.index % count) + 1 : 0;

  return (
    <Box
      role="search"
      dataKind="editor-find-bar"
      motion={{
        initial: { opacity: 0, y: -6 },
        animate: { opacity: 1, y: 0 },
        durationMs: 150,
        ease: 'easeOut',
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        session.closeFind();
      }}
      style={{
        layout: {
          display: 'flex',
          direction: 'column',
          gap: px(6),
          padding: insets(8, 14),
          width: pct(100),
          flexShrink: 0,
        },
        material: new SolidMaterial(colorToken('surfaceSecondary', 0.72)),
        border: {
          width: 0,
          style: 'solid',
          color: CLEAR,
          sides: { bottom: { width: 1, color: colorToken('borderSubtle') } },
        },
      }}
    >
      <Box
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            gap: px(6),
            width: pct(100),
          },
        }}
      >
        <Tool
          label={find.showReplace ? t('Hide Replace') : t('Show Replace')}
          icon={find.showReplace ? 'chevron-down' : 'chevron-right'}
          width={24}
          action={() => session.setFind({ showReplace: !find.showReplace })}
        />
        <Input
          autoFocus
          fullWidth
          clearable
          aria-label={t('Find')}
          placeholder={t('Find')}
          icon={<KgxIcon name="search" size={14} />}
          value={find.query}
          onChange={(query) => session.setFind({ query, index: 0 })}
          onSubmit={() => session.findStep(1)}
          style={{ layout: { flexGrow: 1, minWidth: px(120) } }}
        />
        <ModeChip
          label="Aa"
          title={t('Match Case')}
          active={find.caseSensitive}
          onClick={() => session.setFind({ caseSensitive: !find.caseSensitive, index: 0 })}
        />
        <ModeChip
          label="ab"
          title={t('Whole Word')}
          active={find.wholeWord}
          onClick={() => session.setFind({ wholeWord: !find.wholeWord, index: 0 })}
        />
        <ModeChip
          label=".*"
          title={t('Regular Expression')}
          active={find.regex}
          onClick={() => session.setFind({ regex: !find.regex, index: 0 })}
        />
        <Text
          size={11.5}
          tone="secondary"
          ariaLive="polite"
          style={{
            layout: { minWidth: px(62), flexShrink: 0 },
            typography: { tabularNums: true, align: 'right' },
          }}
        >
          {find.query === ''
            ? ''
            : count === 0
              ? t('No match')
              : t('{at} of {count}', { at: shownIndex, count })}
        </Text>
        <Tool
          label={t('Previous Match')}
          icon="chevron-up"
          action={count > 0 ? () => session.findStep(-1) : undefined}
        />
        <Tool
          label={t('Next Match')}
          icon="chevron-down"
          action={count > 0 ? () => session.findStep(1) : undefined}
        />
        <Tool label={t('Close Find')} icon="close" action={() => session.closeFind()} />
      </Box>

      {find.showReplace && (
        <Box
          style={{
            layout: {
              display: 'flex',
              direction: 'row',
              alignItems: 'center',
              gap: px(6),
              padding: insets(0, 0, 0, 30),
              width: pct(100),
            },
          }}
        >
          <Input
            fullWidth
            clearable
            aria-label={t('Replace with')}
            placeholder={t('Replace with…')}
            value={find.replace}
            onChange={(replace) => session.setFind({ replace })}
            onSubmit={() => session.replaceCurrent()}
            style={{ layout: { flexGrow: 1, minWidth: px(120) } }}
          />
          <Button size="sm" disabled={count === 0} onClick={() => session.replaceCurrent()}>
            {t('Replace')}
          </Button>
          <Button size="sm" disabled={count === 0} onClick={() => session.replaceAll()}>
            {t('Replace All')}
          </Button>
        </Box>
      )}
    </Box>
  );
}
