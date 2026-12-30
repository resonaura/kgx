/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, rgba, SolidMaterial } from '@kgx/ir';
import { systemColor } from '@kgx/theme-mizu';
import { Box, GlassRim, Pressable, useKgxUi } from '@kgx/ui';
import { useColorTint } from '../../../view/themed.js';
import { isDrawn, Sign, Written } from './signs.js';

export const KEY = 48;
export const GAP = 6;
const HOLD_MS = 600;

/**
 * Four groups, told apart by how light they are, with a colour only for what counts: `sign` counts,
 * `figure` is what numbers are made of, `tool` takes back, and `more` is everything else.
 */
export type KeyLook = 'sign' | 'tool' | 'figure' | 'more';
const LIGHT = {
  dark: { tool: 0.55, figure: 0.32, more: 0.2 },
  light: { tool: 0.42, figure: 0.22, more: 0.13 },
};

export interface KeyProps {
  readonly label: string;
  /** What a screen reader says, where the label is only a sign. */
  readonly name?: string;
  readonly look: KeyLook;
  readonly on?: boolean;
  readonly disabled?: boolean;
  /** Lower than the others, beside a number. */
  readonly size?: { readonly height: number; readonly text: number };
  readonly action: () => void;
  /** Held down for a while. */
  readonly held?: (() => void) | undefined;
}

export function Key({ label, name = label, look, on, disabled, size, action, held }: KeyProps) {
  const { theme, viewport } = useKgxUi();
  const tint = useColorTint();
  const height = size?.height ?? KEY;
  const timer = React.useRef<ReturnType<typeof setTimeout>>(undefined);
  const done = React.useRef(false);
  const rest = (): void => clearTimeout(timer.current);
  React.useEffect(() => () => clearTimeout(timer.current), []);
  const gray = {
    ...systemColor('Neutral', theme.mode, tint),
    a: on ? 0.7 : look === 'sign' ? 1 : LIGHT[theme.mode === 'dark' ? 'dark' : 'light'][look],
  };
  const sign = look === 'sign';
  const ink = sign ? rgba(255, 255, 255) : colorToken('textPrimary');
  return (
    <Pressable
      ariaLabel={name}
      ariaPressed={on || undefined}
      disabled={disabled ?? false}
      onActivate={() => {
        rest();
        if (!done.current) action();
        done.current = false;
      }}
      {...(held
        ? {
            onPointerDown: () => {
              done.current = false;
              timer.current = setTimeout(() => {
                done.current = true;
                held();
              }, HOLD_MS);
            },
            onPointerUp: rest,
            onPointerLeave: () => {
              rest();
              done.current = false;
            },
          }
        : {})}
      style={{
        layout: {
          position: 'relative',
          overflow: 'hidden',
          ...(size ? {} : { width: px(0), flexGrow: 1 }),
          minWidth: px(0),
          flexShrink: 1,
          height: px(height),
          padding: insets(0),
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          justifyContent: 'center',
        },
        corners: corners(height / 2, 'round'),
        cursor: 'default',
        opacity: disabled ? 0.4 : 1,
        material: new SolidMaterial(sign ? colorToken('hueOrange') : gray),
      }}
    >
      {isDrawn(label) ? (
        <Sign name={label} size={sign ? 25 : 23} color={ink} width={sign ? 2 : 1.6} />
      ) : (
        <Written
          text={label}
          size={
            size?.text ?? (look === 'more' || label.length > 3 ? 15 : label.length > 1 ? 20 : 22)
          }
          weight={look === 'more' ? 500 : 400}
          color={ink}
        />
      )}
      {!viewport.reducedTransparency && (
        <GlassRim preset="pill" radiusPx={height / 2} continuous={false} opacity={0.8} />
      )}
    </Pressable>
  );
}

/** Rows of keys that share the room there is. */
export function Keys({
  rows,
  columns,
  beside,
  children,
}: {
  readonly rows: readonly (readonly string[])[];
  readonly columns: number;
  /** Next to other keys, and not under them. */
  readonly beside: boolean;
  readonly children: (key: string) => React.ReactNode;
}) {
  return (
    <Box
      style={{
        layout: {
          display: 'flex',
          direction: 'column',
          gap: px(GAP),
          ...(beside ? { width: px(0), minWidth: px(0), flexGrow: columns } : {}),
        },
      }}
    >
      {rows.map((row) => (
        <Box
          key={row.join(' ')}
          style={{ layout: { display: 'flex', direction: 'row', gap: px(GAP) } }}
        >
          {row.map((key) => (
            <React.Fragment key={key}>{children(key)}</React.Fragment>
          ))}
        </Box>
      ))}
    </Box>
  );
}
