/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  pct,
  px,
  SolidMaterial,
  transparentColor,
  type UiStyleSpec,
} from '@kgx/ir';
import { Box, KgxIcon, Pressable, ScrollView, Text } from '@kgx/ui';
import type { ColorState } from '../../../core/icc/port.js';
import { Profile } from '../../../core/icc/profile.js';
import { phraseWords, type Said } from '../../../locale/phrase.js';
import { useTranslation } from '../../../locale/i18n.js';
import { SIGNS } from '../../sysinfo/signs.js';
import type { ColorLook, ColorSession } from '../session.js';

export const useLook = ({ view, known }: ColorSession): ColorLook => {
  React.useSyncExternalStore(known.subscribe, known.state, known.state);
  return React.useSyncExternalStore(view.subscribe, view.state, view.state);
};
export const useColors = ({ port }: ColorSession): ColorState =>
  React.useSyncExternalStore(port.subscribe, port.state, port.state);

/** A profile once it is read, or why it is not. */
export function useProfile(
  session: ColorSession,
  id: string | undefined,
): { readonly profile: Profile | null; readonly trouble: Said | null } {
  React.useSyncExternalStore(session.known.subscribe, session.known.state, session.known.state);
  const found = session.profile(id);
  return found instanceof Profile
    ? { profile: found, trouble: null }
    : { profile: null, trouble: found };
}

type Layout = NonNullable<UiStyleSpec['layout']>;
export const LINE: Layout = { display: 'flex', direction: 'row', alignItems: 'center' };
export const PILE: Layout = {
  display: 'flex',
  direction: 'column',
  minWidth: px(0),
  // What does not fit is scrolled, and not pressed together.
  flexShrink: 0,
};

/** A part of a tree that opens and shuts. */
export function Branch({
  label,
  open,
  toggle,
  children,
}: {
  readonly label: string;
  readonly open: boolean;
  readonly toggle: () => void;
  readonly children: React.ReactNode;
}): React.ReactElement {
  return (
    <Box style={{ layout: { width: pct(100), padding: insets(0, 0, 6, 0) } }}>
      <Pressable
        ariaLabel={label}
        ariaExpanded={open}
        onActivate={toggle}
        style={{
          layout: {
            ...LINE,
            gap: px(4),
            width: pct(100),
            height: px(28),
            padding: insets(0, 6, 0, 2),
          },
        }}
      >
        <KgxIcon
          icon={open ? SIGNS.open : SIGNS.closed}
          size={14}
          color={colorToken('textMuted')}
        />
        <Text size={11.5} weight={600} tone="muted">
          {label}
        </Text>
      </Pressable>
      {open && children}
    </Box>
  );
}

export function Leaf({
  label,
  note,
  on,
  indent = 20,
  select,
}: {
  readonly label: string;
  readonly note?: string;
  readonly on: boolean;
  readonly indent?: number;
  readonly select: () => void;
}): React.ReactElement {
  return (
    <Pressable
      ariaLabel={label}
      ariaSelected={on}
      onActivate={select}
      style={{
        layout: {
          ...LINE,
          gap: px(8),
          width: pct(100),
          height: px(note === undefined ? 27 : 40),
          padding: insets(0, 8, 0, indent),
        },
        corners: corners(8, 'superellipse', 1.4),
        material: new SolidMaterial(on ? colorToken('selectionHighlight') : transparentColor),
        states: on
          ? {}
          : { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.06)) } },
      }}
    >
      <Box style={{ layout: { ...PILE, flexGrow: 1, width: px(0), gap: px(1) } }}>
        <Text size={12.5} style={{ typography: { truncate: true, align: 'left' } }}>
          {label}
        </Text>
        {note !== undefined && (
          <Text size={11} tone="muted" style={{ typography: { truncate: true, align: 'left' } }}>
            {note}
          </Text>
        )}
      </Box>
    </Pressable>
  );
}

/** The list at the left of a tab, with what is done to it below. */
export function Side({
  width,
  label,
  foot,
  children,
}: {
  readonly width: number;
  readonly label: string;
  readonly foot?: React.ReactNode;
  readonly children: React.ReactNode;
}): React.ReactElement {
  return (
    <Box
      role="group"
      ariaLabel={label}
      style={{
        layout: { ...PILE, width: px(width), height: pct(100), flexShrink: 0 },
        border: {
          width: 0,
          color: colorToken('border'),
          sides: { right: { width: 1, color: colorToken('border') } },
        },
      }}
    >
      <ScrollView
        style={{ layout: { flexGrow: 1, height: px(0), padding: insets(6, 10, 10, 10) } }}
      >
        {children}
      </ScrollView>
      {foot && (
        <Box
          style={{ layout: { ...LINE, gap: px(6), padding: insets(6, 10, 10, 10), flexShrink: 0 } }}
        >
          {foot}
        </Box>
      )}
    </Box>
  );
}

export function Note({ said }: { readonly said: Said }): React.ReactElement {
  const t = useTranslation();
  return (
    <Box
      role="status"
      style={{
        layout: {
          ...LINE,
          justifyContent: 'center',
          flexGrow: 1,
          width: pct(100),
          padding: insets(20, 30),
        },
      }}
    >
      <Text size={13} tone="secondary" style={{ typography: { align: 'center' } }}>
        {phraseWords(said, t)}
      </Text>
    </Box>
  );
}

/** A name and what stands beside it. */
export function Fact({
  name,
  children,
}: {
  readonly name: string;
  readonly children: string;
}): React.ReactElement {
  return (
    <Box style={{ layout: { ...LINE, alignItems: 'start', gap: px(10), width: pct(100) } }}>
      <Text
        size={12}
        tone="muted"
        style={{ layout: { width: px(120), flexShrink: 0 }, typography: { align: 'right' } }}
      >
        {name}
      </Text>
      <Text
        size={12}
        style={{
          layout: { flexGrow: 1, width: px(0) },
          typography: { tabularNums: true },
        }}
      >
        {children}
      </Text>
    </Box>
  );
}
