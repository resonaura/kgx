/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial } from '@kgx/ir';
import { Box, KgxIcon, Pressable, Row, Stack, Text, Toggle } from '@kgx/ui';
import { useLocalize, useTranslation } from '../../locale/i18n.js';
import { formatSystemDate, useSystemTimeLocale } from '../../locale/system.js';
import { isEntryAllowed, type TccClientType, type TccEntry } from '../../privacy/types.js';

export function appTitleOf(
  entry: TccEntry,
  installed: readonly { readonly id: string; readonly name: string }[],
): string {
  if (entry.appName) return entry.appName;
  return installed.find((app) => app.id === entry.client)?.name ?? entry.client;
}

export function clientTypeBadge(
  clientType: TccClientType,
): 'Flatpak' | 'Executable' | 'Windows' | 'App' {
  if (clientType === 'flatpak_id') return 'Flatpak';
  if (clientType === 'executable_path') return 'Executable';
  if (clientType === 'wine_prefix') return 'Windows';
  return 'App';
}

export function PrivacyEntryRow({
  entry,
  installed,
  selected,
  highlighted,
  onSelect,
  onToggle,
}: {
  readonly entry: TccEntry;
  readonly installed: readonly { readonly id: string; readonly name: string }[];
  readonly selected: boolean;
  readonly highlighted: boolean;
  readonly onSelect: () => void;
  readonly onToggle: (nextAllowed: boolean) => void;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const system = useSystemTimeLocale();

  const name = appTitleOf(entry, installed);
  const allowed = isEntryAllowed(entry);
  const subtitle =
    entry.indirectObject !== ''
      ? t('Controls “{app}”', {
          app: installed.find((a) => a.id === entry.indirectObject)?.name ?? entry.indirectObject,
        })
      : entry.expiresAt !== null
        ? t('Expires {date}', { date: formatSystemDate(system, new Date(entry.expiresAt)) })
        : `${localize(clientTypeBadge(entry.clientType))} · ${entry.client}`;

  return (
    <Pressable
      onActivate={onSelect}
      style={{
        layout: { padding: insets(4, 6) },
        corners: corners(8),
        ...(selected || highlighted
          ? {
              material: new SolidMaterial(colorToken('controlFill')),
              border: {
                width: 1,
                style: 'solid',
                color: colorToken(highlighted ? 'accent' : 'border'),
              },
            }
          : {}),
      }}
    >
      <Row justify="between" align="center" gapPx={10}>
        <Row align="center" gapPx={10} style={{ layout: { minWidth: px(0), flexGrow: 1 } }}>
          <Box
            style={{
              layout: {
                width: px(28),
                height: px(28),
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              },
              corners: corners(7, 'superellipse'),
              material: new SolidMaterial(colorToken('surfaceElevated')),
              border: { width: 1, style: 'solid', color: colorToken('border') },
            }}
          >
            <KgxIcon
              name={entry.clientType === 'wine_prefix' ? 'package' : 'app-window'}
              size={15}
              color={colorToken('textSecondary')}
            />
          </Box>
          <Stack gapPx={1} style={{ layout: { minWidth: px(0), flexGrow: 1 } }}>
            <Text size={13} weight={500} style={{ typography: { truncate: true } }}>
              {name}
            </Text>
            <Text size={11} tone="secondary" style={{ typography: { truncate: true } }}>
              {subtitle}
            </Text>
          </Stack>
        </Row>
        <Toggle isOn={allowed} onIsOnChange={onToggle} />
      </Row>
    </Pressable>
  );
}
