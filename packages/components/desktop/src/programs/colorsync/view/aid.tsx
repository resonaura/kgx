/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { Box, Button, ScrollView, Text } from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import { phraseWords } from '../../../locale/phrase.js';
import type { AidEntry, ColorSession } from '../session.js';
import { LINE, PILE, useColors, useLook } from './parts.js';

const Entry = React.memo(function Entry({ entry }: { readonly entry: AidEntry }) {
  const t = useTranslation();
  const { name, path, findings, failed } = entry;
  return (
    <Box style={{ layout: { ...PILE, gap: px(2), width: pct(100), padding: insets(0, 0, 8, 0) } }}>
      <Text size={12} weight={600}>
        {path ?? name}
      </Text>
      {failed !== undefined && (
        <Text size={12} tone="critical" style={{ layout: { padding: insets(0, 0, 0, 14) } }}>
          {phraseWords(failed, t)}
        </Text>
      )}
      {failed === undefined && findings.length === 0 && (
        <Text size={12} tone="muted" style={{ layout: { padding: insets(0, 0, 0, 14) } }}>
          {t('No problems found.')}
        </Text>
      )}
      {findings.map(({ text, tag, fixed }) => (
        <Text
          key={`${text} ${tag ?? ''}`}
          size={12}
          tone={fixed ? 'secondary' : 'critical'}
          style={{ layout: { padding: insets(0, 0, 0, 14) } }}
        >
          {[tag && `‘${tag}’:`, t(text), fixed && t('Fixed.')].filter(Boolean).join(' ')}
        </Text>
      ))}
    </Box>
  );
});

/** Looks at all profiles of the computer and puts right what can be. */
export function Aid({ session }: { readonly session: ColorSession }): React.ReactElement {
  const t = useTranslation();
  const { aid } = useLook(session);
  const { profiles } = useColors(session);
  const busy = aid?.done === false;
  const bad = aid?.entries.filter(
    ({ findings, failed }) => failed !== undefined || findings.some(({ fixed }) => !fixed),
  ).length;
  return (
    <Box
      style={{
        layout: {
          ...PILE,
          gap: px(12),
          width: pct(100),
          height: pct(100),
          padding: insets(4, 18, 16, 18),
        },
      }}
    >
      <Text size={12} tone="secondary">
        {t(
          'Verify looks for mistakes in the color profiles of this computer. Repair puts right what can be, and changes no color.',
        )}
      </Text>
      <Box
        role="log"
        ariaLabel={t('Profile First Aid')}
        style={{
          layout: { ...PILE, flexGrow: 1, height: px(0), width: pct(100), overflow: 'hidden' },
          corners: corners(12, 'superellipse', 1.4),
          material: new SolidMaterial(colorToken('textPrimary', 0.04)),
        }}
      >
        <ScrollView style={{ layout: { height: pct(100), padding: insets(12, 14) } }}>
          {aid?.entries.map((entry) => (
            <Entry key={entry.id} entry={entry} />
          ))}
          {!aid && (
            <Text size={12} tone="muted">
              {t('Profiles: {count}', { count: profiles.length })}
            </Text>
          )}
        </ScrollView>
      </Box>
      <Box style={{ layout: { ...LINE, gap: px(8), width: pct(100), flexShrink: 0 } }}>
        <Text
          size={12}
          tone={bad ? 'critical' : 'secondary'}
          role="status"
          style={{ layout: { flexGrow: 1, width: px(0) }, typography: { truncate: true } }}
        >
          {!aid
            ? ''
            : busy
              ? t('Checked {done} of {count}…', { done: aid.entries.length, count: aid.of })
              : bad
                ? t('Profiles with problems: {count}', { count: bad })
                : t('All profiles are in order.')}
        </Text>
        <Button disabled={busy} onClick={() => session.attempt(() => session.aid('verify'))}>
          {t('Verify')}
        </Button>
        <Button
          variant="primary"
          disabled={busy}
          onClick={() => session.attempt(() => session.aid('repair'))}
        >
          {t('Repair')}
        </Button>
      </Box>
    </Box>
  );
}
