/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, rgba, SolidMaterial } from '@kgx/ir';
import { Box, Pressable, Row, SearchField, Text } from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import type { Condition } from '../library/types.js';
import { searchHints } from '../menus.js';
import { ASPECT_NAMES } from '../names.js';
import type { MailSession } from '../session.js';
import { SignButton, useLeaving, useLook, type Translate } from './parts.js';

export function tokenWords({ what, value }: Condition, t: Translate): string {
  if (what === 'date')
    return value === '1' ? t('Last 24 Hours') : t('Last {count} Days', { count: Number(value) });
  if (value === '') return t(ASPECT_NAMES[what]);
  return `${t(ASPECT_NAMES[what])}: ${value}`;
}

export const CROSS = {
  body: '<path fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" d="M7 7L17 17M17 7L7 17"/>',
  width: 24,
  height: 24,
};

/** A search of words and of tokens, that it offers while one writes. */
export function Search({
  session,
  width,
}: {
  readonly session: MailSession;
  readonly width: number;
}): React.ReactElement {
  const t = useTranslation();
  const { query, searching } = useLook(session);
  const [on, setOn] = React.useState(false);
  const going = useLeaving(() => setOn(false));
  const { tokens, text } = query;
  const hints = on ? searchHints(session, text) : null;
  const add = (token: Condition): void => {
    const others = tokens.filter(({ what }) => what !== token.what || what === 'text');
    session.search({ tokens: [...others, token], text: '' });
  };
  const line = (
    key: string,
    words: string,
    detail: string,
    press: () => void,
  ): React.ReactElement => (
    <Pressable
      key={key}
      role="option"
      ariaLabel={`${words} ${detail}`}
      onActivate={press}
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          gap: px(6),
          height: px(28),
          padding: insets(0, 10),
          width: pct(100),
        },
        corners: corners(8, 'superellipse', 1.4),
        states: { hover: { material: new SolidMaterial(colorToken('selectionHighlight')) } },
      }}
    >
      <Text size={12.5} style={{ layout: { flexShrink: 0 } }}>
        {words}
      </Text>
      <Text size={12.5} tone="muted" style={{ typography: { truncate: true } }}>
        {detail}
      </Text>
    </Pressable>
  );
  return (
    <Box style={{ layout: { position: 'relative', width: px(width), flexShrink: 0, zIndex: 4 } }}>
      <SearchField
        key={searching}
        autoFocus={searching > 0}
        aria-label={t('Mailbox Search')}
        placeholder={t('Search')}
        value={text}
        onChange={(next) => session.search({ tokens, text: next })}
        onFocus={() => {
          going.stay();
          setOn(true);
        }}
        onBlur={going.leave}
      />
      {hints && (hints.words.length > 0 || hints.tokens.length > 0) && (
        <Box
          role="listbox"
          ariaLabel={t('Suggestions')}
          style={{
            layout: {
              position: 'absolute',
              display: 'flex',
              direction: 'column',
              inset: { right: px(0), top: px(38) },
              width: px(Math.max(width, 250)),
              padding: insets(6),
            },
            corners: corners(14, 'superellipse', 1.4),
            material: new SolidMaterial(colorToken('surfaceElevated')),
            border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
            shadows: [{ offsetX: 0, offsetY: 8, blurRadius: 28, color: rgba(0, 0, 0, 0.24) }],
          }}
        >
          {hints.people.map(({ name, address }) =>
            line(address, name, name === address ? '' : address, () =>
              add({ what: 'from', how: 'has', value: address }),
            ),
          )}
          {hints.words.map((token) =>
            line(token.what, `${t(ASPECT_NAMES[token.what])}:`, token.value, () => add(token)),
          )}
          {hints.tokens.map((token) =>
            line(`${token.what} ${token.value}`, tokenWords(token, t), '', () => add(token)),
          )}
        </Box>
      )}
    </Box>
  );
}

/** The tokens of the search, each with a way to take it out. */
export function Tokens({ session }: { readonly session: MailSession }): React.ReactElement | null {
  const t = useTranslation();
  const { query } = useLook(session);
  if (query.tokens.length === 0) return null;
  return (
    <Row wrap gapPx={5} style={{ layout: { padding: insets(0, 12, 8, 12), flexShrink: 0 } }}>
      {query.tokens.map((token) => (
        <Row
          key={token.what}
          align="center"
          gapPx={2}
          style={{
            layout: { height: px(24), padding: insets(0, 3, 0, 9), maxWidth: pct(100) },
            corners: corners(12, 'round'),
            material: new SolidMaterial(colorToken('accent', 0.16)),
          }}
        >
          <Text size={12} style={{ typography: { truncate: true, color: colorToken('accent') } }}>
            {tokenWords(token, t)}
          </Text>
          <SignButton
            size={18}
            icon={CROSS}
            color={colorToken('accent')}
            label={t('Remove')}
            onPress={() =>
              session.search({ ...query, tokens: query.tokens.filter((one) => one !== token) })
            }
          />
        </Row>
      ))}
    </Row>
  );
}
