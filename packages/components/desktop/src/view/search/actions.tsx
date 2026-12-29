/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial } from '@kgx/ir';
import { Box, Shortcut, Text } from '@kgx/ui';
import type { SearchAction, SearchHit } from '../../core/search.js';
import { useTranslation, useLocalize } from '../../locale/i18n.js';

export const FOOTER = 34;

/** What can be done with what is chosen, in the place of its preview. */
export function Actions({
  hit,
  at,
  height,
  onAt,
  onRun,
}: {
  readonly hit: SearchHit;
  readonly at: number;
  readonly height: number;
  readonly onAt: (at: number) => void;
  readonly onRun: (action: SearchAction) => void;
}) {
  const localize = useLocalize();
  const t = useTranslation();
  return (
    <Box
      role="menu"
      ariaLabel={t('Actions: {name}', { name: hit.title })}
      style={{ layout: { height: px(height), padding: insets(8), overflow: 'auto' } }}
    >
      {hit.actions.map((action, index) => (
        <Box
          key={action.id}
          role="menuitem"
          ariaLabel={localize(action.label)}
          ariaSelected={index === at}
          onPointerEnter={() => onAt(index)}
          onPress={() => onRun(action)}
          style={{
            layout: {
              display: 'flex',
              direction: 'row',
              alignItems: 'center',
              height: px(34),
              padding: insets(0, 12),
            },
            corners: corners(10, 'round'),
            cursor: 'default',
            ...(index === at
              ? { material: new SolidMaterial(colorToken('textPrimary', 0.1)) }
              : {}),
          }}
        >
          <Text
            size={13}
            weight={500}
            style={{
              typography: { color: colorToken(action.destructive ? 'hueRed' : 'textPrimary') },
            }}
          >
            {localize(action.label)}
          </Text>
        </Box>
      ))}
    </Box>
  );
}

/** Says what Enter does, and which keys show the rest. */
export function Footer({
  hit,
  action,
  open,
  problem,
  onRun,
  onToggle,
}: {
  readonly hit: SearchHit;
  /** What Enter does now. */
  readonly action: SearchAction;
  readonly open: boolean;
  readonly problem: string | null;
  readonly onRun: () => void;
  readonly onToggle: () => void;
}) {
  const part = (label: string, keys: string, press: () => void): React.ReactElement => (
    <Box
      role="button"
      ariaLabel={label}
      onPress={press}
      style={{
        layout: { display: 'flex', direction: 'row', alignItems: 'center', gap: px(6) },
        cursor: 'default',
      }}
    >
      <Text tone="secondary" size={12}>
        {label}
      </Text>
      <Shortcut keys={keys} size={12} />
    </Box>
  );
  return (
    <Box
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          justifyContent: 'end',
          gap: px(18),
          height: px(FOOTER),
          padding: insets(6, 12, 0, 12),
        },
        selectNone: true,
      }}
    >
      {problem !== null && (
        <Box role="alert" style={{ layout: { flexGrow: 1, flexShrink: 1, minWidth: px(0) } }}>
          <Text size={12} style={{ typography: { color: colorToken('hueRed'), truncate: true } }}>
            {problem}
          </Text>
        </Box>
      )}
      {part(action.label, '↵', onRun)}
      {hit.actions.length > 1 && part(open ? 'Back' : 'Actions', '⇥', onToggle)}
    </Box>
  );
}
