/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { Box, Button, KgxBadge, Row, Stack, Text } from '@kgx/ui';
import { GOOGLE_FONTS_CATALOG } from './catalog.js';
import type { FontsSession } from './session.js';
import type { FontFamilyRecord } from './types.js';
import { useTranslation, useLocalize } from '../../locale/i18n.js';
import { phrase } from '../../locale/phrase.js';

/** One-click Google Fonts directory view inside the Fonts app. */
export function GoogleCatalogView({
  installed,
  query,
  busy,
  session,
}: {
  readonly installed: readonly FontFamilyRecord[];
  readonly query: string;
  readonly busy: boolean;
  readonly session: FontsSession;
}): React.ReactElement {
  const localize = useLocalize();
  const t = useTranslation();
  const installedSet = new Set(installed.map((f) => f.family.toLowerCase()));
  const needle = query.trim().toLowerCase();
  const items = GOOGLE_FONTS_CATALOG.filter((item) => {
    if (!needle) return true;
    return `${item.family} ${item.category} ${item.designer} ${item.scripts.join(' ')}`
      .toLowerCase()
      .includes(needle);
  });

  return (
    <Stack gapPx={12} style={{ layout: { width: pct(100), padding: insets(8, 22, 24, 22) } }}>
      <Text size={12.5} tone="secondary">
        {t(
          'Install curated open-source fonts from Google Fonts directly into YuzuOS. On Linux they are downloaded to ~/.local/share/fonts/YuzuOS and registered via fontconfig.',
        )}
      </Text>
      <Box
        style={{
          layout: {
            display: 'grid',
            gridColumns: 2,
            gap: px(12),
            width: pct(100),
          },
        }}
      >
        {items.map((item) => {
          const has = installedSet.has(item.family.toLowerCase());
          return (
            <Stack
              key={item.family}
              gapPx={8}
              style={{
                layout: { padding: insets(14, 16) },
                corners: corners(16, 'superellipse', 1.4),
                material: new SolidMaterial(colorToken('surfaceSecondary')),
                border: { width: 0.5, style: 'solid', color: colorToken('borderSubtle') },
              }}
            >
              <Row align="center" justify="between" gapPx={8}>
                <Stack gapPx={2} style={{ layout: { minWidth: px(0), flexGrow: 1 } }}>
                  <Text size={15} weight={600} style={{ typography: { truncate: true } }}>
                    {item.family}
                  </Text>
                  <Text size={11.5} tone="muted">
                    {item.designer} · {item.scripts.map((script) => localize(script)).join(', ')}
                  </Text>
                </Stack>
                <Button
                  size="sm"
                  variant={has ? 'plain' : 'glass'}
                  disabled={has || busy || !session.host.installGoogleFont}
                  onPress={() => {
                    void session.host.installGoogleFont?.(item).then(
                      (rec) =>
                        session.notify(
                          phrase('Installed “{name}” from Google Fonts.', { name: rec.family }),
                        ),
                      (err: unknown) => session.notify(String(err)),
                    );
                  }}
                >
                  {has ? t('Installed') : t('Install')}
                </Button>
              </Row>
              <Row gapPx={6} wrap>
                <KgxBadge label={localize(item.category)} />
                <KgxBadge label={t('Weights: {count}', { count: item.weights.length })} />
                <KgxBadge label={item.license} />
              </Row>
            </Stack>
          );
        })}
      </Box>
    </Stack>
  );
}
