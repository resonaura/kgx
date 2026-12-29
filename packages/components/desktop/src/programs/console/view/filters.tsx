/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { ActionMenu, Box, Pressable, Text } from '@kgx/ui';
import { localizeMenu, useLocalize, useTranslation } from '../../../locale/i18n.js';
import { FIELDS, type Token } from '../log/query.js';
import { FIELD_NAMES } from '../names.js';
import type { ConsoleSession } from '../session.js';
import { Chip, useLook } from './parts.js';

function TokenChip({
  session,
  token,
  at,
}: {
  readonly session: ConsoleSession;
  readonly token: Token;
  readonly at: number;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const [open, setOpen] = React.useState(false);
  const { field, text, not = false } = token;
  return (
    <ActionMenu
      open={open}
      onOpenChange={setOpen}
      align="start"
      aria-label={text}
      items={localizeMenu(
        [
          ...FIELDS.map((one) => ({
            label: FIELD_NAMES[one],
            checked: one === field,
            onSelect: () => session.changeToken(at, { field: one }),
          })),
          'separator' as const,
          {
            label: 'Contains',
            checked: !not,
            onSelect: () => session.changeToken(at, { not: false }),
          },
          {
            label: 'Does Not Contain',
            checked: not,
            onSelect: () => session.changeToken(at, { not: true }),
          },
          'separator' as const,
          { label: 'Remove', destructive: true, onSelect: () => session.changeToken(at, null) },
        ],
        localize,
      )}
      trigger={
        <Pressable
          ariaLabel={`${t(FIELD_NAMES[field])}: ${text}`}
          ariaHasPopup="menu"
          ariaExpanded={open}
          onActivate={() => setOpen(!open)}
          style={{
            layout: {
              display: 'flex',
              direction: 'row',
              alignItems: 'center',
              gap: px(5),
              height: px(24),
              maxWidth: px(230),
              padding: insets(0, 9),
              flexShrink: 0,
            },
            corners: corners(12, 'round'),
            material: new SolidMaterial(colorToken(not ? 'critical' : 'accent', 0.2)),
          }}
        >
          <Text size={11} weight={600} tone={not ? 'critical' : 'accent'}>
            {`${not ? '≠ ' : ''}${t(FIELD_NAMES[field])}`}
          </Text>
          <Text
            size={12}
            style={{ layout: { flexShrink: 1, minWidth: px(0) }, typography: { truncate: true } }}
          >
            {text}
          </Text>
        </Pressable>
      }
    />
  );
}

/** What is wanted of the messages: all or only errors, the words that were typed, and what is hidden. */
export function Filters({ session }: { readonly session: ConsoleSession }): React.ReactElement {
  const t = useTranslation();
  const { errors, tokens, hidden } = useLook(session);
  return (
    <Box
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          wrap: 'wrap',
          alignItems: 'center',
          gap: px(6),
          width: pct(100),
          padding: insets(0, 14, 8, 14),
          flexShrink: 0,
        },
      }}
    >
      <Chip label={t('All Messages')} on={!errors} action={() => session.want({ errors: false })} />
      <Chip
        label={t('Errors and Faults')}
        on={errors}
        action={() => session.want({ errors: true })}
      />
      {tokens.map((token, at) => (
        <TokenChip key={`${token.field} ${token.text}`} session={session} token={token} at={at} />
      ))}
      <Box style={{ layout: { flexGrow: 1 } }} />
      {hidden > 0 && (
        <Chip
          label={t('Hidden kinds of messages: {count}', { count: hidden })}
          action={() => session.showHidden()}
        />
      )}
    </Box>
  );
}
