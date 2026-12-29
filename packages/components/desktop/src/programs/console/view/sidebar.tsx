/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { Box, KgxIcon, Pressable, ScrollView, Text } from '@kgx/ui';
import { REPORT_KINDS } from '../../../core/log/types.js';
import { useTranslation } from '../../../locale/i18n.js';
import { KIND_NAMES } from '../names.js';
import type { ConsoleSession } from '../session.js';
import { SIGNS, type Source } from '../signs.js';
import { useLook } from './parts.js';

function Place({
  label,
  icon,
  on,
  live,
  count,
  action,
}: {
  readonly label: string;
  readonly icon: Source;
  readonly on: boolean;
  readonly live?: boolean;
  readonly count?: number;
  readonly action: () => void;
}): React.ReactElement {
  return (
    <Pressable
      ariaLabel={label}
      ariaSelected={on}
      onActivate={action}
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          gap: px(8),
          width: pct(100),
          height: px(30),
          padding: insets(0, 9),
        },
        corners: corners(9, 'superellipse', 1.4),
        material: new SolidMaterial(on ? colorToken('selectionHighlight') : transparentColor),
        states: on
          ? {}
          : { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.06)) } },
      }}
    >
      <KgxIcon icon={icon} size={17} color={colorToken('accent')} />
      <Text
        size={13}
        style={{
          layout: { flexGrow: 1, width: px(0) },
          typography: { truncate: true, align: 'left' },
        }}
      >
        {label}
      </Text>
      {live !== undefined && (
        <Box
          style={{
            layout: { width: px(8), height: px(8), flexShrink: 0 },
            corners: corners(4, 'round'),
            material: new SolidMaterial(colorToken(live ? 'success' : 'textMuted')),
          }}
        />
      )}
      {count !== undefined && count > 0 && (
        <Text size={11} tone="muted" style={{ typography: { tabularNums: true } }}>
          {String(count)}
        </Text>
      )}
    </Pressable>
  );
}

const Title = ({ children }: { readonly children: string }): React.ReactElement => (
  <Box style={{ layout: { padding: insets(12, 6, 4, 9) } }}>
    <Text size={11} weight={600} tone="muted">
      {children}
    </Text>
  </Box>
);

export function ConsoleSidebar({
  session,
}: {
  readonly session: ConsoleSession;
}): React.ReactElement {
  const t = useTranslation();
  const { place, running } = useLook(session);
  const { device } = session.port;
  return (
    <ScrollView style={{ layout: { height: pct(100), padding: insets(0, 10, 10, 10) } }}>
      <Title>{t('Devices')}</Title>
      <Place
        label={device.name}
        icon={SIGNS[device.kind]}
        on={place === 'device'}
        live={running}
        action={() => session.go('device')}
      />
      <Title>{t('Reports')}</Title>
      {REPORT_KINDS.map((kind) => (
        <Place
          key={kind}
          label={t(KIND_NAMES[kind])}
          icon={SIGNS[kind]}
          on={place === kind}
          {...(kind === 'system' ? {} : { count: session.reportsOf(kind).length })}
          action={() => session.go(kind)}
        />
      ))}
    </ScrollView>
  );
}
