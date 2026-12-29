/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { Box, KgxIcon, Pressable, ScrollView, Text } from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import { GROUP_IDS, GROUPS, type GroupId, type SectionId } from '../model.js';
import { GROUP_NAMES, SECTION_NAMES } from '../names.js';
import type { InfoSession } from '../session.js';
import { SIGNS } from '../signs.js';
import { useLook } from './parts.js';

function Group({
  session,
  id,
  open,
}: {
  readonly session: InfoSession;
  readonly id: GroupId;
  readonly open: boolean;
}): React.ReactElement {
  const t = useTranslation();
  const toggle = (): void => {
    const { open: all } = session.view.state();
    session.set({ open: open ? all.filter((one) => one !== id) : [...all, id] });
  };
  return (
    <Pressable
      ariaLabel={t(GROUP_NAMES[id])}
      ariaExpanded={open}
      onActivate={toggle}
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          gap: px(4),
          width: pct(100),
          height: px(30),
          padding: insets(0, 6, 0, 2),
        },
      }}
    >
      <KgxIcon icon={open ? SIGNS.open : SIGNS.closed} size={14} color={colorToken('textMuted')} />
      <Text size={11.5} weight={600} tone="muted">
        {t(GROUP_NAMES[id])}
      </Text>
    </Pressable>
  );
}

function Section({
  session,
  id,
  on,
}: {
  readonly session: InfoSession;
  readonly id: SectionId;
  readonly on: boolean;
}): React.ReactElement {
  const t = useTranslation();
  const label = t(id === 'software' ? 'Overview' : SECTION_NAMES[id]);
  return (
    <Pressable
      ariaLabel={label}
      ariaSelected={on}
      onActivate={() => session.go(id)}
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          width: pct(100),
          height: px(27),
          padding: insets(0, 8, 0, 20),
        },
        corners: corners(8, 'superellipse', 1.4),
        material: new SolidMaterial(on ? colorToken('selectionHighlight') : transparentColor),
        states: on
          ? {}
          : { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.06)) } },
      }}
    >
      <Text
        size={12.5}
        style={{
          layout: { flexGrow: 1, width: px(0) },
          typography: { truncate: true, align: 'left' },
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function InfoTree({ session }: { readonly session: InfoSession }): React.ReactElement {
  const { open, section } = useLook(session);
  return (
    <ScrollView style={{ layout: { height: pct(100), padding: insets(4, 10, 12, 10) } }}>
      {GROUP_IDS.map((id) => (
        <Box key={id} style={{ layout: { width: pct(100), padding: insets(0, 0, 6, 0) } }}>
          <Group session={session} id={id} open={open.includes(id)} />
          {open.includes(id) &&
            GROUPS[id].map((one) => (
              <Section key={one} session={session} id={one} on={one === section} />
            ))}
        </Box>
      ))}
    </ScrollView>
  );
}
