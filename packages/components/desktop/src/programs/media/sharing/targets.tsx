/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { AppIcon } from '@kgx/shell';
import { Box, KgxIcon, Row, Stack, Text, Switch } from '@kgx/ui';
import { colorToken, corners, insets, px, SolidMaterial } from '@kgx/ir';
import { LayeredIcons } from '../../icons.js';
import { iconLook, WISHES } from '../../../core/wishes.js';
import type { SettingsPort } from '../../../core/settings.js';
import type { NearbyPort } from '../../../nearby/port.js';
import { useLocalize } from '../../../locale/i18n.js';

export const targets = {
  nearby: 'AirDrop',
  mail: 'Mail',
  messages: 'Messages',
  notes: 'Notes',
  photos: 'Add to Photos',
  save: 'Save a Copy…',
  system: 'Share…',
};
export type Target = keyof typeof targets;
export const extensions = Object.keys(targets) as Target[];
export type Receiver = 'mail' | 'notes' | 'messages' | 'photos';
export interface Sharing {
  readonly settings?: SettingsPort;
  readonly copy?: (path: string) => void;
  readonly copyName?: (name: string) => void;
  readonly handoff?: (target: Receiver, path: string) => Promise<void>;
  readonly nearby?: NearbyPort;
}

const icons = new LayeredIcons();
export function Badge({ id, size = 21 }: { readonly id: Target; readonly size?: number }) {
  const picture = icons.get(id, iconLook(WISHES));
  if (picture) return <AppIcon icon={picture} name={targets[id]} size={size} />;
  return (
    <Box
      style={{
        layout: {
          width: px(size),
          height: px(size),
          alignItems: 'center',
          justifyContent: 'center',
          display: 'flex',
        },
        corners: corners(size * 0.26),
        material: new SolidMaterial(colorToken(id === 'nearby' ? 'hueBlue' : 'textMuted')),
      }}
    >
      <KgxIcon
        name={id === 'nearby' ? 'radio' : id === 'save' ? 'download' : 'share'}
        size={size * 0.73}
        color={colorToken('infoForeground')}
      />
    </Box>
  );
}

export function ExtensionList({
  disabled,
  change,
  byApp = false,
}: {
  readonly disabled: readonly string[];
  readonly change: (next: readonly string[]) => void;
  readonly byApp?: boolean;
}) {
  const t = useLocalize();
  const sorted = byApp
    ? [...extensions].sort((a, b) => t(targets[a]).localeCompare(t(targets[b])))
    : extensions;
  return (
    <Stack gapPx={0}>
      {sorted.map((id) => (
        <Row key={id} gapPx={9} style={{ layout: { padding: insets(5, 8) } }}>
          <Badge id={id} size={26} />
          <Stack gapPx={1} style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
            <Text size={13} weight={500}>
              {t(targets[id])}
            </Text>
            <Text size={11} tone="secondary">
              {byApp ? t('Sharing') : 'YuzuOS'}
            </Text>
          </Stack>
          <Switch
            aria-label={t(targets[id])}
            isSelected={!disabled.includes(id)}
            onChange={(on) => change(on ? disabled.filter((key) => key !== id) : [...disabled, id])}
          />
        </Row>
      ))}
    </Stack>
  );
}
