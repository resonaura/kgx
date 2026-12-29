/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  colorToken,
  corners,
  GradientMaterial,
  insets,
  pct,
  px,
  SolidMaterial,
  type SemanticColorToken,
} from '@kgx/ir';
import { Box, Canvas, KgxIcon, KgxUiThemeScope, Text } from '@kgx/ui';
import { useCss } from '../../photos/edit/graph.js';
import { GLYPHS, type Glyph } from '../glyphs.js';
import type { Hue, Library } from '../library/types.js';
import type { ShortcutsLook, ShortcutsSession } from '../session.js';

export const useLook = ({ view }: ShortcutsSession): ShortcutsLook =>
  React.useSyncExternalStore(view.subscribe, view.state, view.state);
export const useLibrary = ({ store }: ShortcutsSession): Library =>
  React.useSyncExternalStore(store.subscribe, store.state, store.state);

/** The colour of the theme for each, and the one that it goes over into. */
const TINTS: Readonly<Record<Hue, readonly [SemanticColorToken, SemanticColorToken]>> = {
  red: ['hueRed', 'hueRose'],
  rose: ['hueRose', 'hueViolet'],
  orange: ['hueOrange', 'hueRed'],
  amber: ['hueAmber', 'hueOrange'],
  yellow: ['hueYellow', 'hueAmber'],
  green: ['hueGreen', 'hueTeal'],
  teal: ['hueTeal', 'hueCyan'],
  cyan: ['hueCyan', 'hueBlue'],
  blue: ['hueBlue', 'hueViolet'],
  violet: ['hueViolet', 'hueRose'],
  gray: ['textMuted', 'textSecondary'],
};
export const tintOf = (hue: Hue): SemanticColorToken => TINTS[hue][0];
export const gradientOf = (hue: Hue): GradientMaterial => {
  const [from, to] = TINTS[hue];
  return new GradientMaterial(
    [
      { color: colorToken(from), offset: 0 },
      { color: colorToken(from), offset: 0.35 },
      { color: colorToken(to), offset: 1.6 },
    ],
    160,
  );
};

/** What is written on a colour: light, but dark on the bright ones, where light is not read. */
export function OnHue({
  hue,
  children,
}: {
  readonly hue: Hue;
  readonly children: React.ReactNode;
}): React.ReactElement {
  const bright = hue === 'yellow' || hue === 'amber';
  return <KgxUiThemeScope mode={bright ? 'light' : 'dark'}>{children}</KgxUiThemeScope>;
}

/** The sign of a shortcut or an action on its colour. */
export function Face({
  glyph,
  hue,
  size = 24,
}: {
  readonly glyph: Glyph;
  readonly hue: Hue;
  readonly size?: number;
}): React.ReactElement {
  return (
    <Box
      style={{
        layout: {
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: px(size),
          height: px(size),
          flexShrink: 0,
        },
        corners: corners(size * 0.28, 'superellipse', 1.4),
        material: gradientOf(hue),
      }}
    >
      <OnHue hue={hue}>
        <KgxIcon icon={GLYPHS[glyph]} size={size * 0.64} color={colorToken('textPrimary')} />
      </OnHue>
    </Box>
  );
}

/** How far something is, around a button. */
export function Ring({
  share,
  size = 30,
}: {
  readonly share: number;
  readonly size?: number;
}): React.ReactElement {
  const css = useCss();
  return (
    <Canvas
      width={size}
      height={size}
      aria-label={`${Math.round(share * 100)}%`}
      onDraw={(context) => {
        context.clearRect(0, 0, size, size);
        context.lineWidth = 2.4;
        context.lineCap = 'round';
        const radius = size / 2 - 1.6;
        context.strokeStyle = css(colorToken('textPrimary', 0.25));
        context.beginPath();
        context.arc(size / 2, size / 2, radius, 0, Math.PI * 2);
        context.stroke();
        context.strokeStyle = css(colorToken('textPrimary'));
        context.beginPath();
        // A little of it is always seen: it runs, also before its first step is done.
        context.arc(
          size / 2,
          size / 2,
          radius,
          -Math.PI / 2,
          -Math.PI / 2 + Math.PI * 2 * Math.max(0.06, share),
        );
        context.stroke();
      }}
      style={{
        layout: { width: px(size), height: px(size), flexShrink: 0 },
        pointerEvents: 'none',
      }}
    />
  );
}

/** Nothing here yet, and what to do about it. */
export function Empty({
  glyph,
  title,
  text,
  children,
}: {
  readonly glyph: Glyph;
  readonly title: string;
  readonly text: string;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Box
      style={{
        layout: {
          display: 'flex',
          direction: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: px(8),
          flexGrow: 1,
          width: pct(100),
          padding: insets(40, 24),
        },
      }}
    >
      <KgxIcon icon={GLYPHS[glyph]} size={42} strokeWidth={1.4} color={colorToken('textMuted')} />
      <Text size={17} weight={600} style={{ typography: { align: 'center' } }}>
        {title}
      </Text>
      <Text
        size={13}
        tone="muted"
        style={{ layout: { maxWidth: px(360) }, typography: { align: 'center' } }}
      >
        {text}
      </Text>
      {children}
    </Box>
  );
}

/** A card in a list of things. */
export function Card({
  children,
  marked,
}: {
  readonly children: React.ReactNode;
  readonly marked?: SemanticColorToken;
}): React.ReactElement {
  return (
    <Box
      style={{
        layout: {
          display: 'flex',
          direction: 'column',
          gap: px(8),
          width: pct(100),
          padding: insets(10, 12),
        },
        corners: corners(14, 'superellipse', 1.4),
        material: new SolidMaterial(colorToken('surfaceElevated')),
        border: {
          width: marked ? 1.5 : 1,
          style: 'solid',
          color: marked ? colorToken(marked) : colorToken('borderSubtle'),
        },
      }}
    >
      {children}
    </Box>
  );
}
