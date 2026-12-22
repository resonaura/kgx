/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, rgba, viewingUnit, type UiStyleSpec } from '@kgx/ir';
import type { HostKeyEvent } from '@kgx/host';
import { useAdaptive } from '../../adaptive/context.js';
import { composeStyles } from '../../styles/sheet.js';
import { useKgxUi } from '../context.js';
import { Pressable } from '../elements.js';
import { RemoteScopeContext, type RemoteStop } from './scope.js';

/** Logical pixels in one unit of a layout that is read across a room. */
export function useViewingUnit(): number {
  return useAdaptive(viewingUnit);
}

const FOCUS_SCALE = 1.06;
const isSelect = (key: string) => key === 'Enter' || key === ' ' || key === 'Select';

export interface RemoteItemProps {
  readonly id?: string;
  readonly ariaLabel: string;
  readonly role?: string;
  readonly ariaPressed?: boolean;
  readonly ariaSelected?: boolean;
  readonly disabled?: boolean;
  /** Has the focus when its scope appears. */
  readonly preferred?: boolean;
  /** Grows when it has the focus. On, unless there is no room for that. */
  readonly lifts?: boolean;
  /** Holding the button presses again and again, as in a volume control. */
  readonly repeats?: boolean;
  readonly radius?: number;
  readonly style?: UiStyleSpec;
  readonly onPress: () => void;
  /** The button is held, which a remote has instead of a second one. */
  readonly onHold?: () => void;
  readonly onFocus?: () => void;
  readonly children?: React.ReactNode | ((focused: boolean) => React.ReactNode);
}

/**
 * Something the remote can be on: a card, a button, a tab. The one with the focus is seen across a
 * room by its light outline, its size and its shadow, so not by colour alone. A button that is held
 * down presses once.
 */
export function RemoteItem({
  id,
  ariaLabel,
  role,
  ariaPressed,
  ariaSelected,
  disabled = false,
  preferred = false,
  lifts = true,
  repeats = false,
  radius,
  style,
  onPress,
  onHold,
  onFocus,
  children,
}: RemoteItemProps): React.ReactElement {
  const { theme, viewport } = useKgxUi();
  const unit = useViewingUnit();
  const scope = React.useContext(RemoteScopeContext);
  const node = React.useRef<unknown>(null);
  const [focused, setFocused] = React.useState(false);
  const latest = React.useRef(focused);
  latest.current = focused;
  const press = React.useRef<'up' | 'down' | 'held'>('up');

  const [stop] = React.useState(() => ({ node: () => node.current, preferred }) as RemoteStop);
  React.useEffect(() => {
    if (disabled) return undefined;
    const remove = scope?.add(stop);
    return () => {
      if (latest.current) scope?.leaving(stop);
      remove?.();
    };
  }, [disabled, scope, stop]);

  const down = (event: HostKeyEvent) => {
    if (!isSelect(event.key) || disabled) return;
    if (event.repeat) {
      if (repeats) return;
      event.preventDefault();
      if (press.current !== 'down') return;
      press.current = 'held';
      onHold?.();
      return;
    }
    press.current = 'down';
    // What can be held is not pressed until it is let go.
    if (onHold) event.preventDefault();
  };
  const up = (event: HostKeyEvent) => {
    if (!isSelect(event.key)) return;
    const pressed = press.current === 'down';
    press.current = 'up';
    if (onHold && pressed) onPress();
  };

  const corner = (radius ?? 14) * unit;
  const ring = Math.max(2, 2.5 * unit);
  const outline = { offsetX: 0, offsetY: 0, blurRadius: 0 };
  const dark = theme.mode === 'dark';
  return (
    <Pressable
      id={id}
      dataKind="remote-item"
      dataAttrs={{ focused: focused ? 'true' : undefined }}
      role={role}
      ariaLabel={ariaLabel}
      ariaPressed={ariaPressed}
      ariaSelected={ariaSelected}
      disabled={disabled}
      preferredFocus={preferred}
      pressableRef={(next: unknown) => void (node.current = next)}
      onActivate={onPress}
      onSecondaryPress={onHold}
      onKeyDown={down}
      onKeyUp={up}
      onFocus={() => {
        setFocused(true);
        scope?.arrived(stop);
        onFocus?.();
      }}
      onBlur={() => {
        press.current = 'up';
        setFocused(false);
      }}
      style={composeStyles(
        {
          corners: corners(corner),
          transitionMs: viewport.reducedMotion ? 0 : 140,
          opacity: disabled ? 0.4 : 1,
        },
        style,
        focused
          ? {
              layout: { zIndex: 1 },
              transform: lifts && !viewport.reducedMotion ? { scale: FOCUS_SCALE } : { scale: 1 },
              shadows: [
                // A dark line between them, because a card may be as light as the outline.
                { ...outline, spreadRadius: ring * 0.8, color: colorToken('canvas') },
                { ...outline, spreadRadius: ring * 1.8, color: colorToken('textPrimary') },
                {
                  offsetX: 0,
                  offsetY: 10 * unit,
                  blurRadius: 28 * unit,
                  color: rgba(0, 0, 0, dark ? 0.55 : 0.28),
                },
              ],
            }
          : { transform: { scale: 1 } },
      )}
    >
      {typeof children === 'function' ? children(focused) : children}
    </Pressable>
  );
}
