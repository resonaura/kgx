/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, px, SolidMaterial, transparentColor, type ColorValue } from '@kgx/ir';
import { Box, KgxIcon, Pressable, Select, Row, Text } from '@kgx/ui';
import { UserAvatar } from '../../../lock/avatar.js';
import type { useTranslation } from '../../../locale/i18n.js';
import type { TimeLocale } from '../../../locale/state.js';
import { formatMoment } from '../../../locale/system.js';
import type { Source } from '../icons.js';
import { plainAddress, shownName } from '../library/people.js';
import type { Address, MailLibrary } from '../library/types.js';
import type { MailLook, MailSession } from '../session.js';

export type Translate = ReturnType<typeof useTranslation>;

export const useLook = ({ view }: MailSession): MailLook =>
  React.useSyncExternalStore(view.subscribe, view.state, view.state);
export const useMail = ({ store }: MailSession): MailLibrary =>
  React.useSyncExternalStore(store.subscribe, store.state, store.state);

/** The time, which goes on while the window is looked at. */
export function useNow(session: MailSession, everyMs = 30_000): number {
  const [now, setNow] = React.useState(session.now);
  React.useEffect(() => {
    const timer = setInterval(() => setNow(session.now()), everyMs);
    return () => clearInterval(timer);
  }, [session, everyMs]);
  return now;
}

const dayOf = (at: number): number => new Date(at).setHours(0, 0, 0, 0);

/** When a message came, as short as one can say it. */
export function shortTime(at: number, now: number, t: Translate, system: TimeLocale): string {
  const days = Math.round((dayOf(now) - dayOf(at)) / 86_400_000);
  if (days === 0) return formatMoment(system, at, { timeStyle: 'short' });
  if (days === 1) return t('Yesterday');
  if (days === -1) return t('Tomorrow');
  if (days > 1 && days < 7) return formatMoment(system, at, { weekday: 'long' });
  const near = Math.abs(days) < 300;
  return formatMoment(
    system,
    at,
    near ? { day: 'numeric', month: 'short' } : { dateStyle: 'short' },
  );
}
export const longTime = (at: number, system: TimeLocale): string =>
  formatMoment(system, at, { dateStyle: 'medium', timeStyle: 'short' });

/** The same colour for a person each time. */
const HUES = ['hueBlue', 'hueGreen', 'hueOrange', 'hueRose', 'hueTeal', 'hueViolet'] as const;
export function Face({ who }: { readonly who: Address }): React.ReactElement {
  const key = plainAddress(who.address);
  const sum = [...key].reduce((all, sign) => (all * 31 + (sign.codePointAt(0) ?? 0)) % 9973, 7);
  const account = {
    id: key,
    name: shownName(who),
    color: HUES[sum % HUES.length] ?? 'controlFill',
  };
  return <UserAvatar account={account} size="small" still />;
}

/** A small button with a sign only. */
export function SignButton({
  label,
  icon,
  onPress,
  size = 24,
  color = colorToken('textSecondary'),
}: {
  readonly label: string;
  readonly icon: Source;
  readonly onPress: () => void;
  readonly size?: number;
  readonly color?: ColorValue;
}): React.ReactElement {
  return (
    <Pressable
      ariaLabel={label}
      title={label}
      onActivate={onPress}
      style={{
        layout: {
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: px(size),
          height: px(size),
          flexShrink: 0,
        },
        corners: corners(size / 2, 'round'),
        material: new SolidMaterial(transparentColor),
        states: { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.08)) } },
      }}
    >
      <KgxIcon icon={icon} size={size * 0.66} color={color} />
    </Pressable>
  );
}

/** What is said where there is nothing. */
export function Nothing({ children }: { readonly children: string }): React.ReactElement {
  return (
    <Box
      style={{
        layout: { display: 'flex', alignItems: 'center', justifyContent: 'center', flexGrow: 1 },
      }}
    >
      <Text size={15} tone="muted" style={{ typography: { align: 'center' } }}>
        {children}
      </Text>
    </Box>
  );
}

/** A hairline at one edge of the box that it is in. */
export function Hair({ side }: { readonly side: 'top' | 'bottom' | 'right' }): React.ReactElement {
  const inset =
    side === 'right'
      ? { right: px(0), top: px(0), bottom: px(0) }
      : { left: px(0), right: px(0), [side]: px(0) };
  return (
    <Box
      ariaHidden
      style={{
        layout: {
          position: 'absolute',
          inset,
          ...(side === 'right' ? { width: px(1) } : { height: px(1) }),
        },
        material: new SolidMaterial(colorToken('borderSubtle')),
        pointerEvents: 'none',
      }}
    />
  );
}

/**
 * A field whose hints are pressed loses the keyboard before the press ends. So it is left only a
 * moment later, and not at all when it is entered again.
 */
export function useLeaving(done: () => void): {
  readonly leave: () => void;
  readonly stay: () => void;
} {
  const timer = React.useRef<ReturnType<typeof setTimeout>>(undefined);
  const last = React.useRef(done);
  last.current = done;
  return React.useMemo(
    () => ({
      leave: () => {
        timer.current = setTimeout(() => last.current(), 180);
      },
      stay: () => clearTimeout(timer.current),
    }),
    [],
  );
}

/** One of several, in a small field. */
export function Choice<Value extends string>({
  label,
  value,
  options,
  onChange,
}: {
  readonly label: string;
  readonly value: Value;
  readonly options: readonly { readonly value: Value; readonly label: string }[];
  readonly onChange: (value: Value) => void;
}): React.ReactElement {
  return <Select aria-label={label} size="sm" items={options} value={value} onChange={onChange} />;
}

/** A choice with its name before it, as a line of settings. */
export function Pick<Value extends string>({
  label,
  selection,
  options,
  onSelectionChange,
}: {
  readonly label: string;
  readonly selection: Value;
  readonly options: readonly { readonly value: Value; readonly label: string }[];
  readonly onSelectionChange: (value: Value) => void;
}): React.ReactElement {
  return (
    <Row align="center" justify="between" gapPx={12} style={{ layout: { flexGrow: 1 } }}>
      <Text size={13} weight={500}>
        {label}
      </Text>
      <Choice label={label} value={selection} options={options} onChange={onSelectionChange} />
    </Row>
  );
}
